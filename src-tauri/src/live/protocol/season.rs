//! One current season for loadouts, imprints and counters. Cultivation saves
//! can include several past seasons or lack the current season altogether.

use super::dirty::{DirtyParseError, DirtyReader, DirtyResult, fields, skip_map};
use crate::live::runtime::events::{ProtocolObservation, SeasonCultivation};
use blueprotobuf_lib::blueprotobuf::{
    CultivateLineData, CultivateLineSubTypeData, SeasonCultivateLineData,
};

pub(super) const SEASON_CULTIVATE_FUNCTION_DEEP_SLEEP: i32 = 800_522;

#[derive(Clone, Copy, PartialEq, prost::Message)]
pub(super) struct SyncSeason {
    #[prost(int32, tag = "1")]
    pub(super) id: i32,
}

#[derive(Default)]
pub(super) struct SeasonContext {
    // #50 and SyncSeason are the same signal. A fallback must never become
    // authoritative just because it once happened to match the server.
    reported_id: Option<i32>,
    pub(super) lines: Option<SeasonCultivateLineData>,
}

impl SeasonContext {
    pub(super) fn report(&mut self, id: i32) {
        if id > 0 {
            self.reported_id = Some(id);
        }
    }

    pub(super) fn current_id(&self) -> i32 {
        self.reported_id
            .or_else(|| {
                // Legacy captures can have only #101. Ignore empty reserved lines.
                self.lines
                    .as_ref()?
                    .season_cultivate_line_map
                    .iter()
                    .filter_map(|(&id, line)| (id > 0 && deep_sleep(line).is_some()).then_some(id))
                    .max()
            })
            .unwrap_or_default()
    }

    pub(super) fn observation(&self, is_baseline: bool) -> ProtocolObservation {
        let season_id = self.current_id();
        let cultivation = self
            .lines
            .as_ref()
            .and_then(|lines| lines.season_cultivate_line_map.get(&season_id))
            .and_then(deep_sleep)
            .map(cultivation);
        ProtocolObservation::SeasonState {
            season_id,
            cultivation,
            is_baseline,
        }
    }
}

fn deep_sleep(line: &CultivateLineData) -> Option<&CultivateLineSubTypeData> {
    line.cultivate_line_map
        .get(&SEASON_CULTIVATE_FUNCTION_DEEP_SLEEP)
        .filter(|projection| !projection.cultivate_line_data_map.is_empty())
}

fn cultivation(projection: &CultivateLineSubTypeData) -> SeasonCultivation {
    let areas = &projection.cultivate_line_data_map;
    let templates: Vec<_> = if projection.cultivate_line_area_list.is_empty() {
        areas
            .iter()
            .filter_map(|(&id, area)| area.is_active.unwrap_or(false).then_some(id))
            .collect()
    } else {
        projection.cultivate_line_area_list.clone()
    };
    let items = templates
        .iter()
        .filter_map(|id| areas.get(id))
        .flat_map(|area| area.cultivate_middle_node_map.values())
        .filter_map(|node| node.item_id)
        .collect();
    SeasonCultivation::new(templates, items)
}

/// #50 also carries history. Only a valid seasonId changes the current season.
pub(super) fn season_center_patch(reader: &mut DirtyReader<'_>) -> DirtyResult<Option<i32>> {
    let mut id = None;
    fields(reader, |field, r| {
        match field {
            1 => {
                let next = r.i32()?;
                if next > 0 {
                    id = Some(next);
                }
            }
            2 | 3 => {
                r.object()?;
            }
            4 => skip_map(r, false, false)?,
            _ => return Err(DirtyParseError::InvalidFieldId(field)),
        }
        Ok(())
    })?;
    Ok(id)
}
