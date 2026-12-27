//! Only the local character receives instance-to-slot links. Keep those
//! links across dirty updates, and publish just the active entry IDs.

use super::dirty::{
    DirtyParseError, DirtyReader, DirtyResult, fields, map_object, patch_map, skip_map,
};
use super::season::SEASON_CULTIVATE_FUNCTION_DEEP_SLEEP;
use crate::live::runtime::events::ProtocolObservation;
use prost::Message;
use std::collections::{HashMap, HashSet};

#[derive(Default)]
pub(super) struct LocalImprints {
    baseline: Option<Loadout>,
}

// A narrow view of SyncContainerData. Older generated bindings discard
// EquipList #7, CultivateMiddleNodeData #2 and CharSerialize #123.
#[derive(Clone, PartialEq, Message)]
struct Snapshot {
    #[prost(message, optional, tag = "1")]
    data: Option<Loadout>,
}

#[derive(Clone, PartialEq, Message)]
struct Loadout {
    #[prost(message, optional, tag = "12")]
    equipment: Option<Equipment>,
    #[prost(message, optional, tag = "101")]
    lines: Option<Lines>,
    #[prost(message, optional, tag = "123")]
    factors: Option<Factors>,
}

#[derive(Clone, PartialEq, Message)]
struct Equipment {
    #[prost(map = "int32, message", tag = "1")]
    worn: HashMap<i32, Equipped>,
    #[prost(map = "int64, message", tag = "7")]
    entries: HashMap<i64, Slots>,
}

#[derive(Clone, PartialEq, Message)]
struct Equipped {
    // The uint64 itemUuid and int64 entry-map key use identical wire bits.
    #[prost(int64, tag = "2")]
    uuid: i64,
}

#[derive(Clone, PartialEq, Message)]
struct Slots {
    #[prost(map = "int32, message", tag = "1")]
    slots: HashMap<i32, Entry>,
}

#[derive(Clone, PartialEq, Message)]
struct Entry {
    #[prost(int32, tag = "2")]
    id: i32,
    #[prost(int32, tag = "3")]
    stored_uid: i32,
}

#[derive(Clone, PartialEq, Message)]
struct Lines {
    #[prost(map = "int32, message", tag = "1")]
    seasons: HashMap<i32, Line>,
}

#[derive(Clone, PartialEq, Message)]
struct Line {
    #[prost(map = "int32, message", tag = "1")]
    functions: HashMap<i32, Projection>,
}

#[derive(Clone, PartialEq, Message)]
struct Projection {
    #[prost(map = "int32, message", tag = "1")]
    areas: HashMap<i32, Area>,
    #[prost(int32, repeated, tag = "2")]
    selected: Vec<i32>,
}

#[derive(Clone, PartialEq, Message)]
struct Area {
    #[prost(map = "int32, message", tag = "2")]
    nodes: HashMap<i32, Node>,
    #[prost(bool, tag = "5")]
    active: bool,
}

#[derive(Clone, PartialEq, Message)]
struct Node {
    #[prost(int32, tag = "1")]
    item_id: i32,
    #[prost(int64, tag = "2")]
    uuid: i64,
}

#[derive(Clone, PartialEq, Message)]
struct Factors {
    #[prost(map = "int32, message", tag = "1")]
    seasons: HashMap<i32, Inventory>,
}

#[derive(Clone, PartialEq, Message)]
struct Inventory {
    #[prost(map = "int64, message", tag = "1")]
    items: HashMap<i64, Factor>,
}

#[derive(Clone, PartialEq, Message)]
struct Factor {
    #[prost(map = "int32, int32", tag = "1")]
    slots: HashMap<i32, i32>,
    #[prost(int32, tag = "2")]
    installed_node: i32,
    #[prost(int64, tag = "3")]
    uuid: i64,
}

impl Loadout {
    fn entries(&self, season_id: i32) -> Option<Vec<i32>> {
        let mut result = Vec::new();
        let mut seen = HashSet::new();
        match season_id {
            5 => {
                let equipment = self.equipment.as_ref()?;
                for item in equipment.worn.values().filter(|item| item.uuid != 0) {
                    if !seen.insert(item.uuid) {
                        return None;
                    }
                    if let Some(entries) = equipment.entries.get(&item.uuid) {
                        for entry in entries.slots.values() {
                            if entry.stored_uid != 0 {
                                // The slot is occupied. A partial update without its
                                // entry id cannot confirm an empty or complete build.
                                if entry.id <= 0 {
                                    return None;
                                }
                                result.push(entry.id);
                            }
                        }
                    }
                }
            }
            4 => {
                let line = self.lines.as_ref()?.seasons.get(&4)?;
                let projection = line.functions.get(&SEASON_CULTIVATE_FUNCTION_DEEP_SLEEP)?;
                let inventory = self.factors.as_ref()?.seasons.get(&4)?;
                if projection
                    .selected
                    .iter()
                    .any(|id| !projection.areas.contains_key(id))
                {
                    return None;
                }
                for (area_id, area) in &projection.areas {
                    if !projection.selected.is_empty()
                        && projection.selected.contains(area_id) != area.active
                    {
                        return None;
                    }
                    if !area.active {
                        continue;
                    }
                    for (node_id, node) in &area.nodes {
                        if node.uuid == 0 && node.item_id == 0 {
                            continue;
                        }
                        let factor = inventory.items.get(&node.uuid)?;
                        if node.uuid == 0
                            || node.item_id <= 0
                            || !seen.insert(node.uuid)
                            || (factor.uuid != 0 && factor.uuid != node.uuid)
                            || factor.installed_node != *node_id
                        {
                            // #101 and #123 may be delivered separately.
                            return None;
                        }
                        result.extend(factor.slots.values().copied().filter(|id| *id > 0));
                    }
                }
            }
            _ => return None,
        }
        // HashMap order is unstable. Identical entries in different slots
        // are distinct copies (including two on the very same S4 factor).
        result.sort_unstable();
        Some(result)
    }
}

impl LocalImprints {
    pub(super) fn has_baseline(&self) -> bool {
        self.baseline.is_some()
    }

    pub(super) fn snapshot(&mut self, bytes: &[u8]) {
        self.baseline = Snapshot::decode(bytes).ok().and_then(|s| s.data);
    }

    pub(super) fn observation(&self, season_id: i32) -> ProtocolObservation {
        ProtocolObservation::LocalImprints {
            entry_ids: self.baseline.as_ref().and_then(|b| b.entries(season_id)),
        }
    }

    pub(super) fn invalidate(&mut self) -> Option<ProtocolObservation> {
        self.baseline
            .take()
            .map(|_| ProtocolObservation::LocalImprints { entry_ids: None })
    }

    /// The caller has already bounded the section. A broken slot patch should
    /// discard the slot baseline without suppressing independent talent updates.
    pub(super) fn patch(&mut self, season_id: i32, field: i32, bytes: &[u8]) -> bool {
        let Some(data) = self.baseline.as_mut() else {
            return false;
        };
        let mut reader = DirtyReader::new(bytes);
        let result = match (season_id, field) {
            (5 | 0, 12) => data
                .equipment
                .as_mut()
                .ok_or(DirtyParseError::UnexpectedEnd)
                .and_then(|gear| equipment_patch(&mut reader, gear)),
            (4 | 0, 101) => data
                .lines
                .as_mut()
                .ok_or(DirtyParseError::UnexpectedEnd)
                .and_then(|lines| lines_patch(&mut reader, lines)),
            (4 | 0, 123) => data
                .factors
                .as_mut()
                .ok_or(DirtyParseError::UnexpectedEnd)
                .and_then(|factors| factors_patch(&mut reader, factors)),
            _ => return false,
        };
        if result.is_err() {
            self.baseline = None;
        }
        true
    }
}

fn equipment_patch(r: &mut DirtyReader<'_>, gear: &mut Equipment) -> DirtyResult<()> {
    fields(r, |field, r| match field {
        1 => patch_map(r, &mut gear.worn, |r| r.i32(), equipped_patch),
        2 => r.object().map(drop),
        4 | 5 => skip_map(r, true, false),
        6 | 8 => skip_map(r, false, false),
        7 => patch_map(r, &mut gear.entries, |r| r.i64(), slots_patch),
        9 => skip_map(r, true, true),
        _ => Err(DirtyParseError::InvalidFieldId(field)),
    })
}

fn equipped_patch(r: &mut DirtyReader<'_>, item: &mut Equipped) -> DirtyResult<()> {
    fields(r, |id, r| {
        match id {
            1 | 3 | 4 => {
                r.i32()?;
            }
            2 => item.uuid = r.i64()?,
            _ => return Err(DirtyParseError::InvalidFieldId(id)),
        }
        Ok(())
    })
}

fn slots_patch(r: &mut DirtyReader<'_>, entries: &mut Slots) -> DirtyResult<()> {
    map_object(r, &mut entries.slots, |r| r.i32(), entry_patch)
}

fn entry_patch(r: &mut DirtyReader<'_>, entry: &mut Entry) -> DirtyResult<()> {
    fields(r, |id, r| {
        match id {
            1 => {
                r.i32()?;
            } // slotAttrId
            2 => entry.id = r.i32()?,
            3 => entry.stored_uid = r.i32()?,
            _ => return Err(DirtyParseError::InvalidFieldId(id)),
        }
        Ok(())
    })
}

fn lines_patch(r: &mut DirtyReader<'_>, lines: &mut Lines) -> DirtyResult<()> {
    map_object(r, &mut lines.seasons, |r| r.i32(), line_patch)
}

fn line_patch(r: &mut DirtyReader<'_>, line: &mut Line) -> DirtyResult<()> {
    fields(r, |id, r| match id {
        1 => patch_map(r, &mut line.functions, |r| r.i32(), projection_patch),
        2 => r.i32().map(|_| ()), // currentCultivateLineSchemeId
        _ => Err(DirtyParseError::InvalidFieldId(id)),
    })
}

fn projection_patch(r: &mut DirtyReader<'_>, projection: &mut Projection) -> DirtyResult<()> {
    fields(r, |id, r| match id {
        1 => patch_map(r, &mut projection.areas, |r| r.i32(), area_patch),
        2 => r.replace_i32s(&mut projection.selected),
        _ => Err(DirtyParseError::InvalidFieldId(id)),
    })
}

fn area_patch(r: &mut DirtyReader<'_>, area: &mut Area) -> DirtyResult<()> {
    fields(r, |id, r| match id {
        1 | 3 => skip_map(r, false, false),
        2 => patch_map(r, &mut area.nodes, |r| r.i32(), node_patch),
        4 => r.i32().map(|_| ()),
        5 => {
            area.active = r.bool()?;
            Ok(())
        }
        _ => Err(DirtyParseError::InvalidFieldId(id)),
    })
}

fn node_patch(r: &mut DirtyReader<'_>, node: &mut Node) -> DirtyResult<()> {
    fields(r, |id, r| {
        match id {
            1 => node.item_id = r.i32()?,
            2 => node.uuid = r.i64()?,
            _ => return Err(DirtyParseError::InvalidFieldId(id)),
        }
        Ok(())
    })
}

fn factors_patch(r: &mut DirtyReader<'_>, factors: &mut Factors) -> DirtyResult<()> {
    map_object(r, &mut factors.seasons, |r| r.i32(), inventory_patch)
}

fn inventory_patch(r: &mut DirtyReader<'_>, inventory: &mut Inventory) -> DirtyResult<()> {
    map_object(r, &mut inventory.items, |r| r.i64(), factor_patch)
}

fn factor_patch(r: &mut DirtyReader<'_>, factor: &mut Factor) -> DirtyResult<()> {
    fields(r, |id, r| {
        match id {
            1 => patch_map(
                r,
                &mut factor.slots,
                |r| r.i32(),
                |r, value| {
                    *value = r.i32()?;
                    Ok(())
                },
            )?,
            2 => factor.installed_node = r.i32()?,
            3 => factor.uuid = r.i64()?,
            _ => return Err(DirtyParseError::InvalidFieldId(id)),
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn full(data: Loadout) -> Vec<u8> {
        Snapshot { data: Some(data) }.encode_to_vec()
    }

    fn expect(entry_ids: Option<Vec<i32>>) -> ProtocolObservation {
        ProtocolObservation::LocalImprints { entry_ids }
    }

    fn ints(words: &[i32]) -> Vec<u8> {
        words.iter().flat_map(|n| n.to_le_bytes()).collect()
    }

    fn object(body: Vec<u8>) -> Vec<u8> {
        [
            ints(&[-2, i32::try_from(body.len()).unwrap()]),
            body,
            ints(&[-3]),
        ]
        .concat()
    }

    fn patch(section: i32, body: Vec<u8>) -> (i32, Vec<u8>) {
        (section, object(body))
    }

    fn apply(
        state: &mut LocalImprints,
        season: i32,
        (field, bytes): (i32, Vec<u8>),
    ) -> Option<ProtocolObservation> {
        state
            .patch(season, field, &bytes)
            .then(|| state.observation(season))
    }

    fn equipment() -> Vec<u8> {
        // Slot zero and index three, a gap where a non-slot attribute lives,
        // one unoccupied slot and one item in the bag. Use a high-bit UUID.
        let worn = HashMap::from([(200, Equipped { uuid: -7 })]);
        let slots = HashMap::from([
            (
                0,
                Entry {
                    id: 1000105,
                    stored_uid: 71,
                },
            ),
            (
                1,
                Entry {
                    id: 1000111,
                    stored_uid: 0,
                },
            ),
            (
                3,
                Entry {
                    id: 1000108,
                    stored_uid: 72,
                },
            ),
        ]);
        let spare = HashMap::from([(
            1,
            Entry {
                id: 1000102,
                stored_uid: 73,
            },
        )]);
        let entries = HashMap::from([(-7, Slots { slots }), (8, Slots { slots: spare })]);
        full(Loadout {
            equipment: Some(Equipment { worn, entries }),
            ..Default::default()
        })
    }

    #[test]
    fn s5_slot_patch_retains_unmentioned_values_and_switches_to_worn_item() {
        let mut state = LocalImprints::default();
        state.snapshot(&equipment());
        assert_eq!(state.observation(5), expect(Some(vec![1000105, 1000108])));
        assert_eq!(apply(&mut state, 5, patch(122, ints(&[1, 99]))), None);
        let slot_update = object(ints(&[2, 1000111]));
        let slots = object([ints(&[1, 0, 1, 1, 3, 0]), slot_update].concat());
        let gear = [ints(&[7, 0, 0, 1, -7, -1]), slots].concat();
        assert_eq!(
            apply(&mut state, 5, patch(12, gear)),
            Some(expect(Some(vec![1000111])))
        );
        let wear = [ints(&[1, 0, 0, 1, 200]), object(ints(&[2, 8, 0]))].concat();
        assert_eq!(
            apply(&mut state, 5, patch(12, wear)),
            Some(expect(Some(vec![1000102])))
        );
        let remove = ints(&[7, 0, 1, 0, 8, 0]);
        assert_eq!(
            apply(&mut state, 5, patch(12, remove)),
            Some(expect(Some(vec![])))
        );
    }

    #[test]
    fn s5_partial_occupied_slot_waits_for_its_effect() {
        let mut state = LocalImprints::default();
        state.snapshot(&equipment());
        let change = |id| {
            let slots = object([ints(&[1, 0, 0, 1, 0]), object(ints(&[2, id]))].concat());
            patch(12, [ints(&[7, 0, 0, 1, -7, -1]), slots].concat())
        };
        assert_eq!(apply(&mut state, 5, change(0)), Some(expect(None)));
        assert_eq!(
            apply(&mut state, 5, change(1000106)),
            Some(expect(Some(vec![1000106, 1000108])))
        );
    }

    #[test]
    fn s4_filters_inactive_nodes_and_keeps_repeated_slots_across_split_updates() {
        let area = |active, id| Area {
            active,
            nodes: HashMap::from([(
                id,
                Node {
                    item_id: 20030003,
                    uuid: i64::from(id),
                },
            )]),
        };
        let projection = Projection {
            areas: HashMap::from([(14, area(false, 300)), (15, area(true, 310))]),
            selected: vec![15],
        };
        let line = Line {
            functions: HashMap::from([(800522, projection)]),
        };
        let lines = Lines {
            seasons: HashMap::from([(4, line)]),
        };
        let factor = |id, entry_id| Factor {
            installed_node: id,
            uuid: i64::from(id),
            slots: HashMap::from([(1, 0), (3, entry_id), (4, entry_id)]),
        };
        let inventory = Inventory {
            items: HashMap::from([(300, factor(300, 12011)), (310, factor(310, 31811))]),
        };
        let factors = Factors {
            seasons: HashMap::from([(4, inventory)]),
        };
        let bytes = full(Loadout {
            lines: Some(lines),
            factors: Some(factors),
            ..Default::default()
        });
        let mut state = LocalImprints::default();
        state.snapshot(&bytes);
        assert_eq!(state.observation(4), expect(Some(vec![31811, 31811])));
        // Switch areas, then receive #123 after #101. A factor with an
        // unresolved installation must not keep the previous area's IDs.
        let factor_patch = |node| {
            let item = [ints(&[1, 0, 0, 1, 300, 0]), object(ints(&[2, node]))].concat();
            patch(123, [ints(&[1, 0, 0, 1, 4]), object(item)].concat())
        };
        apply(&mut state, 4, factor_patch(0));
        let mut select = ints(&[1, 0, 0, 2, 15]);
        select.extend(object([ints(&[5]), vec![0]].concat()));
        select.extend(ints(&[14]));
        select.extend(object([ints(&[5]), vec![1]].concat()));
        select.extend(ints(&[2, 1, 14]));
        let line = [ints(&[2, 3, 1, 0, 0, 1, 800522]), object(select)].concat();
        let switch = patch(101, [ints(&[1, 0, 0, 1, 4]), object(line)].concat());
        assert_eq!(apply(&mut state, 4, switch), Some(expect(None)));
        assert_eq!(
            apply(&mut state, 4, factor_patch(300)),
            Some(expect(Some(vec![12011, 12011])))
        );
    }

    #[test]
    fn invalid_patch_drops_the_baseline() {
        let mut state = LocalImprints::default();
        state.snapshot(&equipment());
        assert_eq!(
            apply(&mut state, 5, patch(12, ints(&[7, 0, 0, 1]))),
            Some(expect(None))
        );
        assert_eq!(apply(&mut state, 5, patch(12, ints(&[7, -4]))), None);
        state.snapshot(&full(Loadout::default()));
        assert_eq!(state.observation(5), expect(None));
    }
}
