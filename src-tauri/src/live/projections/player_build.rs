//! Read the current loadout for both hover inspection and the first combat fact.

use crate::live::entity_id::uid_from_uuid;
use crate::live::imprints;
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
    let season_id = entities.current_season_id();
    let local = entities.local_player() == Some(state.entity);
    let mut observed = imprints::Counts::default();
    let mut self_buff_ids = Vec::with_capacity(state.active_buffs.len());
    for buff in state.active_buffs.values() {
        if buff.source != Some(state.entity) || buff.expires_mono_ms.is_some_and(|end| end <= now) {
            continue;
        }
        self_buff_ids.push(buff.base_id);
        // Count each live instance before deduplicating the ids for talents and factors.
        if !local && let (Some(id), Some(origin)) = (season_id, buff.imprint_origin) {
            observed.observe(id, buff.base_id, origin);
        }
    }
    self_buff_ids.sort_unstable();
    self_buff_ids.dedup();
    let imprints = if local {
        season_id.and_then(|id| imprints::direct(id, entities.local_imprint_entries()?))
    } else {
        observed.into_observed()
    };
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
        season_id,
        self_buff_ids,
        imprints,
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
