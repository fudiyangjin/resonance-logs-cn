//! Duty-skill and fantasy cooldowns of teammates that do not share theirs,
//! derived from what the game syncs about every nearby character:
//!
//! - the learned-skill list (`AttrSkillLevelIdList`) tells which duty skills a
//!   teammate has and at which level (not which four are equipped), and which
//!   two fantasies are equipped at which remodel stage;
//! - each cast (`AttrSkillId`, with level, begin time and instance uuid in the
//!   same delta) starts the table cooldown of that skill at that level or
//!   stage.
//!
//! Duty skills ignore every cooldown effect. Fantasies follow the cooldown
//! attributes too, which the game does not sync for others; of those only
//! Time Decree's team-wide acceleration shows, as a buff on the teammate.
//!
//! A cast becomes the sample the server would have sent that teammate, and an
//! acceleration edge re-anchors it the way the server resends the bearer's
//! cooldowns, so the HUD interpolates it exactly like a shared one. Nothing is
//! corrected from cast intervals.

use std::collections::HashMap;

use crate::live::duty_skills::{self, Charges, DutySkill};
use crate::live::entity_id::{canonical_player_uuid, uid_from_uuid};
use crate::live::fantasy_skills::FantasySkill;
use crate::live::projections::monster_roster::MAX_SKILL_TIME_SKEW_MS;
use crate::live::protocol::attrs as attr_type;
use crate::live::runtime::entity_context::EntityContext;
use crate::live::runtime::events::{
    BuffEvent, BuffTransition, DomainEnvelope, DomainEvent, EntityKind, EntityUuid, SkillLevel,
    SkillPhase,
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

/// 冷却缩减提升, which Time Decree (3921) puts on the whole team for 20 s:
/// fantasy cooldowns run faster while it lasts. On the local player it comes
/// with `AttrCdAcceleratePct` 10000 (stage 5 caster), and the server resends
/// every cooldown on both edges with the progress so far.
const FANTASY_ACCELERATE_BUFF: i32 = 2_110_034;
/// The acceleration in ten-thousandths: 5000 at stage 0
/// (`SkillFightLevelTable` 392101 attrPer) plus 1000 per remodel stage
/// (`SkillAoyiStarTable` attrPer of 3921).
const DECREE_ACCELERATE_BASE: f32 = 5_000.0;
const DECREE_ACCELERATE_PER_STAGE: f32 = 1_000.0;
const DECREE_MAX_STAGE: u8 = 5;

/// Acceleration rate of a Time Decree cast at `stage`; an unknown stage is
/// the highest, the one seen in practice.
fn decree_accelerate_rate(stage: Option<u8>) -> f32 {
    let stage = stage.unwrap_or(DECREE_MAX_STAGE).min(DECREE_MAX_STAGE);
    (DECREE_ACCELERATE_BASE + DECREE_ACCELERATE_PER_STAGE * f32::from(stage)) / 10_000.0
}

/// A skill whose cooldown is derived from casts.
#[derive(Debug, Clone, Copy)]
enum CastRule {
    Duty(&'static DutySkill),
    Fantasy(FantasySkill),
}

impl CastRule {
    fn of(skill_id: i32) -> Option<Self> {
        duty_skills::get(skill_id)
            .map(Self::Duty)
            .or_else(|| FantasySkill::new(skill_id).map(Self::Fantasy))
    }
}

/// What one cast puts on cooldown.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct CastCooldown {
    /// The cooldown, or one charge of a multi-charge skill, in ms.
    duration_ms: i32,
    max_charges: Option<u8>,
}

impl CastCooldown {
    fn duty(rule: &DutySkill, level: u8) -> Self {
        match rule.charges() {
            Some(Charges { max, per_charge_ms }) => Self {
                duration_ms: per_charge_ms,
                max_charges: Some(max),
            },
            None => Self {
                duration_ms: rule.cooldown_ms(level),
                max_charges: None,
            },
        }
    }

    fn fantasy(skill: FantasySkill, stage: u8) -> Self {
        Self {
            duration_ms: skill.cooldown_ms(stage),
            max_charges: skill.max_charges(),
        }
    }

    /// Progress at which every charge is back.
    fn full_ms(self) -> i64 {
        i64::from(self.max_charges.unwrap_or(1)) * i64::from(self.duration_ms)
    }
}

/// A synthesized sample with the cooldown it was made from.
#[derive(Debug, Clone, Copy)]
struct ObservedSample {
    sample: CdSample,
    cooldown: CastCooldown,
}

impl ObservedSample {
    /// Cooldown progress (the charge pool of a multi-charge skill) at
    /// `at_server_ms`, capped once every charge is back.
    fn progress_at(&self, at_server_ms: i64) -> i64 {
        let elapsed = at_server_ms
            .saturating_sub(self.sample.anchor_server_ms)
            .max(0);
        let speed = 1.0 + f64::from(self.sample.accelerate_rate);
        let progress = i64::from(self.sample.valid_cd_time) + (elapsed as f64 * speed) as i64;
        progress.min(self.cooldown.full_ms())
    }

    /// What the server resends when the cooldown speed changes: the progress
    /// so far, running at `accelerate_rate` from then on.
    fn reanchor(&mut self, at_server_ms: i64, accelerate_rate: f32) {
        let at = at_server_ms.max(self.sample.anchor_server_ms);
        self.sample.valid_cd_time = i32::try_from(self.progress_at(at)).unwrap_or(i32::MAX);
        self.sample.anchor_server_ms = at;
        self.sample.accelerate_rate = accelerate_rate;
    }
}

#[derive(Debug, Default)]
pub(super) struct ObservedTeam {
    members: HashMap<CharId, ObservedMember>,
}

#[derive(Debug, Default)]
pub(super) struct ObservedMember {
    /// Last identity seen in view; kept while the teammate is out of it.
    name: String,
    class_id: i32,
    school_id: Option<i32>,
    duty_id: Option<i32>,
    /// Learned duty skills and their levels; `None` until the list is seen.
    learned: Option<Vec<(i32, u8)>>,
    /// Equipped fantasies and their remodel stages, by skill id; `None`
    /// until the list is seen.
    fantasies: Option<Vec<(FantasySkill, u8)>>,
    /// The Time Decree buff instance on the teammate and its rate.
    accelerate: Option<(i64, f32)>,
    /// Latest synthesized sample per skill id.
    samples: HashMap<i32, ObservedSample>,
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

    pub(super) const fn school_and_duty(&self) -> (Option<i32>, Option<i32>) {
        (self.school_id, self.duty_id)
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

    /// The equipped fantasies with their stages, by skill id; until the list
    /// is seen, the fantasies already seen cast.
    pub(super) fn fantasies(&self) -> Vec<(FantasySkill, u8)> {
        if let Some(equipped) = &self.fantasies {
            return equipped.clone();
        }
        let mut seen: Vec<(FantasySkill, u8)> = self
            .samples
            .keys()
            .filter_map(|skill_id| FantasySkill::new(*skill_id))
            .map(|skill| (skill, 0))
            .collect();
        seen.sort_unstable();
        seen
    }

    pub(super) fn samples(&self) -> impl Iterator<Item = &CdSample> {
        self.samples.values().map(|observed| &observed.sample)
    }

    fn learned_level(&self, skill_id: i32) -> Option<u8> {
        self.learned
            .as_ref()?
            .iter()
            .find_map(|(id, level)| (*id == skill_id).then_some(*level))
    }

    /// Remodel stage of an equipped fantasy; 0 (the longest cooldown) while
    /// unknown.
    fn fantasy_stage(&self, skill: FantasySkill) -> u8 {
        self.fantasies
            .as_ref()
            .and_then(|equipped| {
                equipped
                    .iter()
                    .find_map(|(id, stage)| (*id == skill).then_some(*stage))
            })
            .unwrap_or(0)
    }

    fn accelerate_rate(&self) -> f32 {
        self.accelerate.map_or(0.0, |(_, rate)| rate)
    }

    fn set_skill_levels(&mut self, levels: &[SkillLevel]) -> bool {
        let learned: Vec<(i32, u8)> = levels
            .iter()
            .filter(|level| duty_skills::get(level.skill_id).is_some())
            .map(|level| (level.skill_id, level.level))
            .collect();
        let mut fantasies: Vec<(FantasySkill, u8)> = levels
            .iter()
            .filter_map(|level| {
                FantasySkill::new(level.skill_id).map(|skill| (skill, level.remodel_level))
            })
            .collect();
        fantasies.sort_unstable();
        let changed =
            self.learned.as_ref() != Some(&learned) || self.fantasies.as_ref() != Some(&fantasies);
        self.learned = Some(learned);
        self.fantasies = Some(fantasies);
        changed
    }

    /// Restarts every fantasy cooldown at the current speed from
    /// `at_server_ms`. Returns whether there was one.
    fn reanchor_fantasies(&mut self, at_server_ms: i64) -> bool {
        let rate = self.accelerate_rate();
        let mut changed = false;
        for observed in self.samples.values_mut() {
            if FantasySkill::new(observed.sample.skill_id()).is_some() {
                observed.reanchor(at_server_ms, rate);
                changed = true;
            }
        }
        changed
    }
}

impl ObservedTeam {
    pub(super) fn member(&self, char_id: CharId) -> Option<&ObservedMember> {
        self.members.get(&char_id)
    }

    /// Returns whether anything a teammate row or card shows changed.
    pub(super) fn observe(
        &mut self,
        envelope: &DomainEnvelope,
        entities: &EntityContext,
        identity: &ShareIdentity,
    ) -> bool {
        match &envelope.event {
            // A teammate's spec, shown on their card, comes and changes with
            // the entity's identity.
            DomainEvent::IdentityChanged {
                entity,
                previous,
                current,
            } if previous.school_id != current.school_id => {
                self.member_mut(entity.uuid, entities, identity).is_some()
            }
            DomainEvent::AttributeChanged {
                entity,
                attr_id: attr_type::ATTR_CUR_DUTY_ID,
                ..
            } => self.member_mut(entity.uuid, entities, identity).is_some(),
            DomainEvent::SkillLevelsChanged { entity, levels } => self
                .member_mut(entity.uuid, entities, identity)
                .is_some_and(|member| member.set_skill_levels(levels)),
            DomainEvent::SkillLifecycleChanged {
                caster,
                skill_id,
                phase: SkillPhase::Observed,
                ..
            } => match CastRule::of(*skill_id) {
                Some(rule) => {
                    self.observe_cast(envelope, entities, identity, caster.uuid, rule, *skill_id)
                }
                None => false,
            },
            DomainEvent::BuffChanged(event) => {
                self.observe_buff(envelope, entities, identity, event)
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
        rule: CastRule,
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

        let (cooldown, accelerate_rate) = match rule {
            CastRule::Duty(rule) => (CastCooldown::duty(rule, level), 0.0),
            CastRule::Fantasy(skill) => (
                CastCooldown::fantasy(skill, member.fantasy_stage(skill)),
                member.accelerate_rate(),
            ),
        };
        if cooldown.duration_ms <= 0 {
            return false;
        }
        let observed = synthesize(
            cooldown,
            skill_id * 100 + i32::from(level.max(1)),
            anchor_server_ms,
            accelerate_rate,
            member.samples.get(&skill_id),
        );
        member.samples.insert(skill_id, observed);
        true
    }

    fn observe_buff(
        &mut self,
        envelope: &DomainEnvelope,
        entities: &EntityContext,
        identity: &ShareIdentity,
        event: &BuffEvent,
    ) -> bool {
        let state = &event.state;
        let reset_delay_ms = (event.transition == BuffTransition::Applied)
            .then(|| reset_delay_ms(state.base_id))
            .flatten();
        if reset_delay_ms.is_none() && state.base_id != FANTASY_ACCELERATE_BUFF {
            return false;
        }
        let Some(offset) = entities.server_clock_offset_ms() else {
            return false;
        };
        let Some(member) = self.member_mut(state.target.uuid, entities, identity) else {
            return false;
        };
        let at_server_ms = envelope.occurred_at_ms.saturating_sub(offset);

        if let Some(delay_ms) = reset_delay_ms {
            let cleared_at = at_server_ms + delay_ms;
            member.ignore_before_server_ms = member.ignore_before_server_ms.max(cleared_at);
            let had_samples = !member.samples.is_empty();
            member.samples.clear();
            return had_samples;
        }
        match event.transition {
            BuffTransition::Baseline | BuffTransition::Applied => {
                let stage = entities.fantasy_remodel_level(
                    state.source.map(|source| source.uuid),
                    state.source_config_id,
                );
                member.accelerate = Some((state.instance_id, decree_accelerate_rate(stage)));
            }
            BuffTransition::Removed
                if member
                    .accelerate
                    .is_some_and(|(instance_id, _)| instance_id == state.instance_id) =>
            {
                member.accelerate = None;
            }
            _ => return false,
        }
        member.reanchor_fantasies(at_server_ms)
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
                changed |= member.set_skill_levels(&state.skill_levels);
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
        if state.is_present {
            (member.school_id, member.duty_id) = (state.identity.school_id, state.duty_id());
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
/// 0, or for a multi-charge skill the charge pool left after spending one
/// (an unknown pool starts full).
fn synthesize(
    cooldown: CastCooldown,
    skill_level_id: i32,
    anchor_server_ms: i64,
    accelerate_rate: f32,
    previous: Option<&ObservedSample>,
) -> ObservedSample {
    let (cd_type, valid_cd_time) = match cooldown.max_charges {
        None => (CD_TYPE_NORMAL, 0),
        Some(_) => {
            let pool = previous
                .filter(|previous| previous.sample.cd_type == CD_TYPE_CHARGE)
                .map_or(cooldown.full_ms(), |previous| {
                    previous.progress_at(anchor_server_ms)
                });
            let left = (pool - i64::from(cooldown.duration_ms)).max(0);
            (CD_TYPE_CHARGE, i32::try_from(left).unwrap_or(i32::MAX))
        }
    };
    ObservedSample {
        sample: CdSample {
            skill_level_id,
            duration: cooldown.duration_ms,
            cd_type,
            valid_cd_time,
            calculated_duration: cooldown.duration_ms,
            accelerate_rate,
            anchor_server_ms,
        },
        cooldown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn duty(skill_id: i32, level: u8) -> CastCooldown {
        CastCooldown::duty(duty_skills::get(skill_id).expect("duty skill"), level)
    }

    fn fantasy(skill_id: i32, stage: u8) -> CastCooldown {
        CastCooldown::fantasy(FantasySkill::new(skill_id).expect("fantasy"), stage)
    }

    #[test]
    fn a_cast_starts_the_level_cooldown_from_zero() {
        let sample = synthesize(duty(3024, 4), 302_404, 1_000, 0.0, None).sample;
        assert_eq!(sample.skill_level_id, 302_404);
        assert_eq!(sample.duration, 90_000);
        assert_eq!(sample.calculated_duration, 90_000);
        assert_eq!(sample.cd_type, CD_TYPE_NORMAL);
        assert_eq!(sample.valid_cd_time, 0);
        assert_eq!(sample.anchor_server_ms, 1_000);
    }

    #[test]
    fn charges_spend_from_a_full_pool_and_refill_over_time() {
        let spirit = duty(3612, 1);
        let first = synthesize(spirit, 361_201, 0, 0.0, None);
        assert_eq!(first.sample.cd_type, CD_TYPE_CHARGE);
        assert_eq!(first.sample.duration, 80_000);
        assert_eq!(first.sample.valid_cd_time, 80_000, "one charge left");

        let second = synthesize(spirit, 361_201, 5_000, 0.0, Some(&first));
        assert_eq!(
            second.sample.valid_cd_time, 5_000,
            "both spent, 5 s refilled"
        );

        let later = synthesize(spirit, 361_201, 400_000, 0.0, Some(&second));
        assert_eq!(later.sample.valid_cd_time, 80_000, "refills cap at full");
    }

    #[test]
    fn an_impossible_cast_empties_the_pool() {
        let spirit = duty(3612, 1);
        let first = synthesize(spirit, 361_201, 0, 0.0, None);
        let second = synthesize(spirit, 361_201, 0, 0.0, Some(&first));
        let third = synthesize(spirit, 361_201, 0, 0.0, Some(&second));
        assert_eq!(third.sample.valid_cd_time, 0);
    }

    #[test]
    fn a_fantasy_cast_starts_the_cooldown_of_its_stage() {
        let sample = synthesize(fantasy(3971, 5), 397_101, 0, 0.0, None).sample;
        assert_eq!(sample.duration, 80_000, "120 s at stage 0");
        assert_eq!(sample.cd_type, CD_TYPE_NORMAL);

        let charged = synthesize(fantasy(3948, 5), 394_801, 0, 0.0, None).sample;
        assert_eq!(charged.cd_type, CD_TYPE_CHARGE);
        assert_eq!(charged.duration, 80_000, "120 s per charge at stage 0");
        assert_eq!(charged.valid_cd_time, 80_000, "one of two charges left");
    }

    #[test]
    fn reanchoring_keeps_the_progress_and_changes_the_speed() {
        let mut observed = synthesize(fantasy(3971, 5), 397_101, 0, 0.0, None);
        observed.reanchor(10_000, 1.0);
        assert_eq!(observed.sample.valid_cd_time, 10_000);
        assert_eq!(observed.sample.anchor_server_ms, 10_000);
        // 20 s at double speed, then back to normal.
        observed.reanchor(30_000, 0.0);
        assert_eq!(observed.sample.valid_cd_time, 50_000);
        assert_eq!(observed.sample.accelerate_rate, 0.0);
        observed.reanchor(500_000, 0.0);
        assert_eq!(observed.sample.valid_cd_time, 80_000, "capped once ready");
    }

    #[test]
    fn an_accelerated_pool_refills_faster() {
        let spent = synthesize(fantasy(3969, 5), 396_901, 0, 1.0, None);
        let next = synthesize(fantasy(3969, 5), 396_901, 5_000, 1.0, Some(&spent));
        assert_eq!(spent.sample.valid_cd_time, 60_000);
        assert_eq!(next.sample.valid_cd_time, 10_000, "60 + 2×5 − 60 s");
    }

    #[test]
    fn replays_a_captured_decree_window() {
        // A teammate's 3971 at stage 5 (80 s) in capture 1795011854763, times
        // relative to the cast: Time Decree from 26.882 s to 46.969 s, the
        // next cast at 60.201 s.
        let mut observed = synthesize(fantasy(3971, 5), 397_101, 0, 0.0, None);
        observed.reanchor(26_882, 1.0);
        observed.reanchor(46_969, 0.0);
        let sample = observed.sample;
        let ready = sample.anchor_server_ms + i64::from(sample.duration - sample.valid_cd_time);
        assert_eq!(ready, 59_913);
        assert!(
            (0..1_000).contains(&(60_201 - ready)),
            "cast right when ready"
        );
    }

    #[test]
    fn decree_acceleration_follows_the_caster_stage() {
        assert!((decree_accelerate_rate(Some(5)) - 1.0).abs() < f32::EPSILON);
        assert!((decree_accelerate_rate(Some(0)) - 0.5).abs() < f32::EPSILON);
        assert!((decree_accelerate_rate(None) - 1.0).abs() < f32::EPSILON);
    }
}
