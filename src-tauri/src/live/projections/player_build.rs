//! Read the current loadout for both hover inspection and the first combat fact.

use crate::live::entity_id::uid_from_uuid;
use crate::live::ipc::models::{
    CapturedPlayerBuild, EquippedFantasy, PlayerBuildSnapshot, TeammateDetail, TeammateEquipment,
};
use crate::live::protocol::attrs as attr_type;
use crate::live::runtime::entity_context::{EntityContext, EntityState};
use crate::live::runtime::events::MonoTimeMs;

pub(super) fn read_detail(
    entities: &EntityContext,
    state: &EntityState,
    now: MonoTimeMs,
) -> TeammateDetail {
    let mut self_buff_ids: Vec<_> = state
        .active_buffs
        .values()
        .filter(|buff| {
            buff.source == Some(state.entity) && buff.expires_mono_ms.is_none_or(|end| end > now)
        })
        .map(|buff| buff.base_id)
        .collect();
    self_buff_ids.sort_unstable();
    self_buff_ids.dedup();
    let attr = |id| i32::try_from(state.int_attr(id)?).ok();
    TeammateDetail {
        uuid: state.entity.uuid.0.to_string(),
        name: state.identity.name.clone(),
        class_id: state.identity.profession_id,
        school_id: state.identity.school_id,
        duty_id: state.duty_id(),
        ability_score: attr(attr_type::ATTR_FIGHT_POINT),
        season_strength: attr(attr_type::ATTR_SEASON_STRENGTH),
        equipment: state
            .equipment
            .as_deref()
            .unwrap_or_default()
            .iter()
            .map(|&(slot, equip_id)| TeammateEquipment { slot, equip_id })
            .collect(),
        fantasies: state
            .fantasy_loadout()
            .filter(|_| state.skill_levels_current)
            .map(|(skill, remodel_level)| EquippedFantasy {
                skill_id: skill.id(),
                remodel_level,
            })
            .collect(),
        season_id: entities.active_season_id(),
        self_buff_ids,
    }
}

pub(super) fn capture(
    entities: &EntityContext,
    state: &EntityState,
    captured_at_ms: i64,
    now: MonoTimeMs,
) -> Option<CapturedPlayerBuild> {
    let uuid = state.entity.uuid;
    let roles = entities.roles(uuid);
    if !roles.is_local_player && !roles.is_team_member {
        return None;
    }

    let detail = read_detail(entities, state, now);
    let mut snapshot = PlayerBuildSnapshot {
        detail,
        talent_node_ids: None,
        template_ids: None,
        factor_item_ids: None,
    };
    let has_talents_and_factors = if roles.is_local_player {
        let talent = entities.local_talent();
        if talent.profession_id == state.identity.profession_id
            && talent.talent_stage_cfg_id == state.identity.school_id
        {
            snapshot.talent_node_ids = entities.local_talent_nodes().map(<[i32]>::to_vec);
        }
        (snapshot.template_ids, snapshot.factor_item_ids) = entities.local_season_build().unzip();
        snapshot.talent_node_ids.is_some() && snapshot.factor_item_ids.is_some()
    } else {
        // Without the season, a template buff cannot be mapped to its root.
        state.has_buff_snapshot && snapshot.detail.season_id.is_some()
    };
    Some(CapturedPlayerBuild {
        uid: uid_from_uuid(uuid.0),
        distribution: entities
            .game_client()
            .map(|client| client.as_str().to_owned()),
        captured_at_ms,
        can_group: state.equipment.is_some()
            && state.skill_levels_current
            && state.identity.school_id.is_some()
            && has_talents_and_factors,
        snapshot,
    })
}
