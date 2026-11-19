//! Duty-skill cooldowns of teammates that do not share theirs, derived from
//! what the game syncs about every nearby character:
//!
//! - the learned-skill list (`AttrSkillLevelIdList`) tells which duty skills a
//!   teammate has and at which level (not which four are equipped);
//! - each cast (`AttrSkillId`, with level, begin time and instance uuid in the
//!   same delta) starts a cooldown whose length depends only on skill and
//!   level, because duty skills ignore every cooldown effect.
//!
//! A cast becomes the sample the server would have sent that teammate, so the
//! HUD interpolates it exactly like a shared one. Nothing is corrected from
//! cast intervals.

use std::collections::HashMap;

use crate::live::duty_skills::{self, Charges, DutySkill};
use crate::live::entity_id::{canonical_player_uuid, uid_from_uuid};
use crate::live::projections::monster_roster::MAX_SKILL_TIME_SKEW_MS;
use crate::live::protocol::attrs as attr_type;
use crate::live::runtime::entity_context::EntityContext;
use crate::live::runtime::events::{
    BuffTransition, DomainEnvelope, DomainEvent, EntityKind, EntityUuid, SkillLevel, SkillPhase,
};
use crate::live::team_link::{CdSample, CharId, ShareIdentity};

use super::is_teammate;

const CD_TYPE_NORMAL: i32 = 0;
const CD_TYPE_CHARGE: i32 = 1;

/// Buffs on which the game clears every cooldown of the bearer, with the
/// delay from being applied to the clear. 510072 (英雄本通用团灭恢复血量清理CD:
/// wipe, dungeon start, first boss-room entry) clears ~3.5 s later (the local
/// player's full cooldown packet followed it by 3.53 s); 900122 and 999962
/// clear in the same delta.
const CD_RESET_BUFFS: [(i32, i64); 3] = [(510_072, 3_500), (900_122, 0), (999_962, 0)];

#[derive(Debug, Default)]
pub(super) struct ObservedTeam {
    members: HashMap<CharId, ObservedMember>,
}

#[derive(Debug, Default)]
pub(super) struct ObservedMember {
    /// Last identity seen in view; kept while the teammate is out of it.
    name: String,
    class_id: i32,
    /// Learned duty skills and their levels; `None` until the list is seen.
    learned: Option<Vec<(i32, u8)>>,
    /// Latest synthesized sample per duty skill id.
    samples: HashMap<i32, CdSample>,
    last_cast_uuid: Option<i64>,
    /// Casts before this server time were wiped by a cooldown reset.
    ignore_before_server_ms: i64,
}

impl ObservedMember {
    pub(super) fn name(&self) -> &str {
        &self.name
    }

    pub(super) const fn class_id(&self) -> i32 {
        self.class_id
    }

    /// Whether the teammate learned `skill_id`; `None` while unknown.
    pub(super) fn learns(&self, skill_id: i32) -> Option<bool> {
        self.learned
            .as_ref()
            .map(|learned| learned.iter().any(|(id, _)| *id == skill_id))
    }

    /// A duty skill is drawn when learned, or already seen cast.
    pub(super) fn shows(&self, skill_id: i32) -> bool {
        self.learns(skill_id) == Some(true) || self.samples.contains_key(&skill_id)
    }

    pub(super) fn samples(&self) -> impl Iterator<Item = &CdSample> {
        self.samples.values()
    }

    fn learned_level(&self, skill_id: i32) -> Option<u8> {
        self.learned
            .as_ref()?
            .iter()
            .find_map(|(id, level)| (*id == skill_id).then_some(*level))
    }

    fn set_learned(&mut self, levels: &[SkillLevel]) -> bool {
        let learned: Vec<(i32, u8)> = levels
            .iter()
            .filter(|level| duty_skills::get(level.skill_id).is_some())
            .map(|level| (level.skill_id, level.level))
            .collect();
        if self.learned.as_ref() == Some(&learned) {
            return false;
        }
        self.learned = Some(learned);
        true
    }
}

impl ObservedTeam {
    pub(super) fn member(&self, char_id: CharId) -> Option<&ObservedMember> {
        self.members.get(&char_id)
    }

    /// Returns whether anything a teammate row shows changed.
    pub(super) fn observe(
        &mut self,
        envelope: &DomainEnvelope,
        entities: &EntityContext,
        identity: &ShareIdentity,
    ) -> bool {
        match &envelope.event {
            DomainEvent::SkillLevelsChanged { entity, levels } => self
                .member_mut(entity.uuid, entities, identity)
                .is_some_and(|member| member.set_learned(levels)),
            DomainEvent::SkillLifecycleChanged {
                caster,
                skill_id,
                phase: SkillPhase::Observed,
                ..
            } => match duty_skills::get(*skill_id) {
                Some(rule) => {
                    self.observe_cast(envelope, entities, identity, caster.uuid, rule, *skill_id)
                }
                None => false,
            },
            DomainEvent::BuffChanged(event) if event.transition == BuffTransition::Applied => {
                let Some(delay_ms) = reset_delay_ms(event.state.base_id) else {
                    return false;
                };
                let Some(offset) = entities.server_clock_offset_ms() else {
                    return false;
                };
                let Some(member) = self.member_mut(event.state.target.uuid, entities, identity)
                else {
                    return false;
                };
                let cleared_at = envelope.occurred_at_ms.saturating_sub(offset) + delay_ms;
                member.ignore_before_server_ms = member.ignore_before_server_ms.max(cleared_at);
                let had_samples = !member.samples.is_empty();
                member.samples.clear();
                had_samples
            }
            _ => false,
        }
    }

    fn observe_cast(
        &mut self,
        envelope: &DomainEnvelope,
        entities: &EntityContext,
        identity: &ShareIdentity,
        caster: EntityUuid,
        rule: &DutySkill,
        skill_id: i32,
    ) -> bool {
        let Some(offset) = entities.server_clock_offset_ms() else {
            return false;
        };
        let Some(member) = self.member_mut(caster, entities, identity) else {
            return false;
        };
        let state = entities.entity(caster);
        let int_attr = |attr_id| state.and_then(|state| state.int_attr(attr_id));

        let cast_uuid = int_attr(attr_type::ATTR_SKILL_UUID);
        if cast_uuid.is_some() && cast_uuid == member.last_cast_uuid {
            return false;
        }
        member.last_cast_uuid = cast_uuid;

        let received_server_ms = envelope.occurred_at_ms.saturating_sub(offset);
        let anchor_server_ms = int_attr(attr_type::ATTR_SKILL_BEGIN_TIME)
            .filter(|begin| begin.abs_diff(received_server_ms) <= MAX_SKILL_TIME_SKEW_MS)
            .unwrap_or(received_server_ms);
        if anchor_server_ms < member.ignore_before_server_ms {
            return false;
        }
        let level = int_attr(attr_type::ATTR_SKILL_LEVEL)
            .and_then(|level| u8::try_from(level).ok())
            .filter(|level| *level > 0)
            .or_else(|| member.learned_level(skill_id))
            .unwrap_or(1);

        let sample = synthesize(
            rule,
            skill_id,
            level,
            anchor_server_ms,
            member.samples.get(&skill_id),
        );
        member.samples.insert(skill_id, sample);
        true
    }

    /// Keeps the roster's members and seeds new ones from the learned lists
    /// already in view (a list seen before joining the team is not resent).
    /// Returns whether a teammate row may have changed.
    pub(super) fn sync_roster(
        &mut self,
        identity: &ShareIdentity,
        entities: &EntityContext,
    ) -> bool {
        let before = self.members.len();
        self.members
            .retain(|char_id, _| is_teammate(identity, *char_id));
        let mut changed = self.members.len() != before;
        for &char_id in &identity.roster {
            if self.members.contains_key(&char_id) || !is_teammate(identity, char_id) {
                continue;
            }
            let uuid = EntityUuid(canonical_player_uuid(char_id.0));
            let Some(state) = entities.entity(uuid) else {
                continue;
            };
            if state.skill_levels.is_empty() {
                continue;
            }
            if let Some(member) = self.member_mut(uuid, entities, identity) {
                changed |= member.set_learned(&state.skill_levels);
            }
        }
        changed
    }

    /// Returns whether a member was dropped.
    pub(super) fn clear(&mut self) -> bool {
        let had_members = !self.members.is_empty();
        self.members.clear();
        had_members
    }

    /// The member for a teammate character, created on first sight, with
    /// its cached identity refreshed from the entity in view.
    fn member_mut(
        &mut self,
        uuid: EntityUuid,
        entities: &EntityContext,
        identity: &ShareIdentity,
    ) -> Option<&mut ObservedMember> {
        let state = entities
            .entity(uuid)
            .filter(|state| state.identity.kind == EntityKind::Character)?;
        let char_id = CharId(uid_from_uuid(uuid.0));
        if !is_teammate(identity, char_id) {
            return None;
        }
        let member = self.members.entry(char_id).or_default();
        if let Some(name) = state.identity.name.as_deref()
            && member.name != name
        {
            name.clone_into(&mut member.name);
        }
        if let Some(class_id) = state.identity.profession_id.filter(|id| *id > 0) {
            member.class_id = class_id;
        }
        Some(member)
    }
}

fn reset_delay_ms(base_id: i32) -> Option<i64> {
    CD_RESET_BUFFS
        .iter()
        .find_map(|(id, delay)| (*id == base_id).then_some(*delay))
}

/// The cooldown sample the server sends the caster for this cast: progress
/// 0 of the level's cooldown, or for a multi-charge skill the charge pool
/// left after spending one (an unknown pool starts full).
fn synthesize(
    rule: &DutySkill,
    skill_id: i32,
    level: u8,
    anchor_server_ms: i64,
    previous: Option<&CdSample>,
) -> CdSample {
    let skill_level_id = skill_id * 100 + i32::from(level.max(1));
    let (duration, cd_type, valid_cd_time) = match rule.charges() {
        None => (rule.cooldown_ms(level), CD_TYPE_NORMAL, 0),
        Some(Charges { max, per_charge_ms }) => {
            let full = i64::from(max) * i64::from(per_charge_ms);
            let pool = previous
                .filter(|sample| sample.cd_type == CD_TYPE_CHARGE)
                .map_or(full, |sample| {
                    let elapsed = anchor_server_ms.saturating_sub(sample.anchor_server_ms);
                    (i64::from(sample.valid_cd_time) + elapsed.max(0)).min(full)
                });
            let left = (pool - i64::from(per_charge_ms)).max(0);
            (
                per_charge_ms,
                CD_TYPE_CHARGE,
                i32::try_from(left).unwrap_or(i32::MAX),
            )
        }
    };
    CdSample {
        skill_level_id,
        duration,
        cd_type,
        valid_cd_time,
        calculated_duration: duration,
        accelerate_rate: 0.0,
        anchor_server_ms,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rule(skill_id: i32) -> &'static DutySkill {
        duty_skills::get(skill_id).expect("duty skill")
    }

    #[test]
    fn a_cast_starts_the_level_cooldown_from_zero() {
        let sample = synthesize(rule(3024), 3024, 4, 1_000, None);
        assert_eq!(sample.skill_level_id, 302_404);
        assert_eq!(sample.duration, 90_000);
        assert_eq!(sample.calculated_duration, 90_000);
        assert_eq!(sample.cd_type, CD_TYPE_NORMAL);
        assert_eq!(sample.valid_cd_time, 0);
        assert_eq!(sample.anchor_server_ms, 1_000);
    }

    #[test]
    fn charges_spend_from_a_full_pool_and_refill_over_time() {
        let first = synthesize(rule(3612), 3612, 1, 0, None);
        assert_eq!(first.cd_type, CD_TYPE_CHARGE);
        assert_eq!(first.duration, 80_000);
        assert_eq!(first.valid_cd_time, 80_000, "one charge left");

        let second = synthesize(rule(3612), 3612, 1, 5_000, Some(&first));
        assert_eq!(second.valid_cd_time, 5_000, "both spent, 5 s refilled");

        let later = synthesize(rule(3612), 3612, 1, 400_000, Some(&second));
        assert_eq!(later.valid_cd_time, 80_000, "refills cap at full");
    }

    #[test]
    fn an_impossible_cast_empties_the_pool() {
        let first = synthesize(rule(3612), 3612, 1, 0, None);
        let second = synthesize(rule(3612), 3612, 1, 0, Some(&first));
        let third = synthesize(rule(3612), 3612, 1, 0, Some(&second));
        assert_eq!(third.valid_cd_time, 0);
    }
}
