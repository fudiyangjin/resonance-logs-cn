//! Teammate fantasy casts: `TeammateFantasy/Started` fires when a teammate
//! (a team member other than the local player) casts a watched fantasy.
//!
//! Other characters' casts reach the domain as `Observed` attribute deltas
//! of `AttrSkillId`, which a later delta may repeat for the same cast, so
//! each caster's last cast instance (`AttrSkillUuid`) is remembered, like
//! the battle roster and the observed teammate cooldowns do. The phrase
//! follows the caster's remodel stage of that fantasy (`AttrSkillLevelIdList`).

use super::VoiceProjection;
use super::rule_book::SubjectKey;
use crate::live::fantasy_skills::FantasySkill;
use crate::live::protocol::attrs as attr_type;
use crate::live::runtime::entity_context::EntityContext;
use crate::live::runtime::events::{BatchId, EntityRef};

/// A team member other than the local player.
pub(super) fn is_teammate(entities: &EntityContext, caster: EntityRef) -> bool {
    let roles = entities.roles(caster.uuid);
    roles.is_team_member && !roles.is_local_player
}

impl VoiceProjection {
    /// `skill_id` has a `TeammateFantasy` rule and `caster` is a teammate.
    pub(super) fn on_teammate_fantasy_cast(
        &mut self,
        caster: EntityRef,
        skill_id: i32,
        batch: BatchId,
        now_ms: i64,
        entities: &EntityContext,
    ) {
        let Some(skill) = FantasySkill::new(skill_id) else {
            return;
        };
        let state = entities.entity(caster.uuid);
        if let Some(cast) = state.and_then(|state| state.int_attr(attr_type::ATTR_SKILL_UUID))
            && self.teammate_casts.insert(caster.uuid, cast) == Some(cast)
        {
            return;
        }
        let key = SubjectKey::TeammateFantasy(skill_id);
        if self.is_first_cast(key, batch) {
            let tier = state.and_then(|state| state.fantasy_remodel(skill));
            self.fire_started(key, now_ms, tier);
        }
    }
}
