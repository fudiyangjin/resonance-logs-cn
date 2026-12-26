//! Decodes one encounter once into the request-independent indexes every
//! review reads.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use super::cache::BurstInputs;
use super::rounds::sweep;
use super::{BuffKey, BuffOwner, Hit, Round, Span, Time};
use crate::database::history_codec::{
    HistoryBuff, HistoryBuffEdge, HistoryCastKind, HistoryEntityContext, HistoryEvent,
    HistoryMetric, HistoryTrackedCast, TrackedCastEdge, decode_history_chunk,
};
use crate::database::history_query::{
    BuffSpanState, EntityIdentity, HistoryQueryError, decode_detail_projection,
    validate_chunk_metadata, validate_projection_metadata,
};
use crate::live::projections::combat::accumulator::CombatHitFact;

/// One encounter, indexed for reviews of the local player's bursts.
#[derive(Default)]
pub(in crate::database) struct PreparedBurst {
    /// `None` when the encounter has no local player: every review is empty.
    pub(super) local: Option<i64>,
    pub(super) end_ms: u64,
    /// Player damage hits (`amount > 0`) in time order.
    pub(super) hits: Box<[Hit]>,
    /// Non-monster actors with any positive hit.
    pub(super) members: BTreeSet<i64>,
    /// Damage dealers per damage target.
    pub(super) members_by_target: BTreeMap<i64, BTreeSet<i64>>,
    /// Buff presence per owner, merged per base id (and across the
    /// teammates of a spec).
    pub(super) buffs: BTreeMap<BuffKey, Vec<Span>>,
    /// Buffs still present (on any of their holders) when the encounter
    /// ended.
    pub(super) open_buffs: BTreeSet<BuffKey>,
    /// Teammates per spec, for the specs owning a recorded buff.
    pub(super) spec_members: BTreeMap<i32, Box<[i64]>>,
    /// Tracked local casts, starts paired with completions FIFO per skill.
    pub(super) cast_rounds: BTreeMap<i32, Vec<Round>>,
    /// Local fantasy releases, one per millisecond.
    pub(super) fantasies: BTreeMap<i32, Vec<Time>>,
    /// Whole-encounter identities, so a short window never re-infers specs.
    pub(super) identities: BTreeMap<i64, EntityIdentity>,
    pub(super) contexts: BTreeMap<i64, HistoryEntityContext>,
}

/// Decoded but not yet indexed facts.
#[derive(Default)]
pub(super) struct RawFacts {
    pub(super) end_ms: u64,
    pub(super) hits: Vec<Hit>,
    pub(super) members: BTreeSet<i64>,
    pub(super) buff_edges: Vec<(Time, HistoryBuff)>,
    pub(super) cast_edges: Vec<(Time, HistoryTrackedCast)>,
    pub(super) fantasies: Vec<(Time, i32)>,
}

impl PreparedBurst {
    pub(super) fn from_inputs(inputs: BurstInputs) -> Result<Self, HistoryQueryError> {
        let BurstInputs {
            version,
            projection,
            chunks,
        } = inputs;
        let snapshot = decode_detail_projection(&projection.data)?;
        validate_projection_metadata(&version.descriptor, &projection, &snapshot)?;
        let local = version.local_player_id;
        let timeline_end = version.timeline_end_ms_exclusive;
        let mut raw = RawFacts {
            end_ms: timeline_end,
            ..RawFacts::default()
        };
        for chunk in chunks {
            let document = decode_history_chunk(&chunk.data, chunk.stream_kind)?;
            validate_chunk_metadata(&chunk, &document)?;
            let events = document.events.into_iter().zip(document.offsets_ms);
            for ((event, ms), sequence) in events.zip(document.sequences) {
                raw.end_ms = raw.end_ms.max(ms.saturating_add(1));
                let at = (ms, sequence);
                match event {
                    HistoryEvent::Hit(hit) if ms < timeline_end => {
                        let is_monster = snapshot
                            .contexts
                            .get(&hit.actor_entity_id)
                            .is_some_and(|context| context.monster_id.is_some());
                        if is_monster || hit.amount == 0 {
                            continue;
                        }
                        raw.members.insert(hit.actor_entity_id);
                        if hit.metric == HistoryMetric::Damage {
                            raw.hits.push(Hit {
                                at,
                                fact: CombatHitFact::from(&hit),
                            });
                        }
                    }
                    // Recording keeps characters only; owners are resolved
                    // once the damage board is known.
                    HistoryEvent::Buff(buff) => raw.buff_edges.push((at, buff)),
                    HistoryEvent::SkillCast(cast)
                        if Some(cast.caster_entity_id) == local
                            && cast.kind == HistoryCastKind::Fantasy =>
                    {
                        if let Ok(id) = i32::try_from(cast.skill_id) {
                            raw.fantasies.push((at, id));
                        }
                    }
                    HistoryEvent::TrackedCast(cast) if Some(cast.caster_entity_id) == local => {
                        raw.cast_edges.push((at, cast));
                    }
                    _ => {}
                }
            }
        }
        let identities = snapshot
            .detail
            .entities
            .into_iter()
            .filter_map(|entity| {
                let id = entity.entity_id.parse::<i64>().ok()?;
                Some((id, EntityIdentity::from(entity)))
            })
            .collect();
        Ok(Self::index(raw, local, identities, snapshot.contexts))
    }

    pub(super) fn index(
        raw: RawFacts,
        local: Option<i64>,
        identities: BTreeMap<i64, EntityIdentity>,
        contexts: BTreeMap<i64, HistoryEntityContext>,
    ) -> Self {
        let RawFacts {
            end_ms,
            mut hits,
            members,
            buff_edges,
            cast_edges,
            fantasies,
        } = raw;
        hits.sort_unstable_by_key(|hit| hit.at);
        let mut members_by_target = BTreeMap::<i64, BTreeSet<i64>>::new();
        for hit in &hits {
            members_by_target
                .entry(hit.fact.target_entity_id)
                .or_default()
                .insert(hit.fact.actor_entity_id);
        }
        let mut prepared = Self {
            local,
            end_ms,
            hits: hits.into_boxed_slice(),
            members,
            members_by_target,
            cast_rounds: pair_cast_rounds(cast_edges),
            fantasies: index_fantasies(fantasies),
            identities,
            contexts,
            ..Self::default()
        };
        prepared.index_buffs(buff_edges);
        prepared
    }

    /// Who owns buffs in the review: the local player, and damage-board
    /// teammates of a known spec. Bystanders and unknown specs are left out.
    fn buff_owners(&self) -> BTreeMap<i64, BuffOwner> {
        let teammates = self
            .members
            .iter()
            .filter(|&&id| Some(id) != self.local)
            .filter_map(|&id| {
                let spec = self
                    .identities
                    .get(&id)
                    .and_then(|identity| identity.class_spec)
                    .or_else(|| {
                        self.contexts
                            .get(&id)
                            .and_then(|context| context.class_spec)
                    })?;
                Some((id, BuffOwner::Spec(spec)))
            });
        self.local
            .map(|id| (id, BuffOwner::Local))
            .into_iter()
            .chain(teammates)
            .collect()
    }

    fn index_buffs(&mut self, mut edges: Vec<(Time, HistoryBuff)>) {
        edges.sort_unstable_by_key(|(at, _)| *at);
        let owners = self.buff_owners();
        let mut states = BTreeMap::<(i64, i32), BuffSpanState<Time>>::new();
        for (at, buff) in edges {
            if !owners.contains_key(&buff.entity_id) {
                continue;
            }
            let state = states.entry((buff.entity_id, buff.base_id)).or_default();
            match buff.edge {
                HistoryBuffEdge::Applied
                | HistoryBuffEdge::Baseline
                | HistoryBuffEdge::Refreshed => {
                    state.set_on(at, buff.expires_offset_ms.map(|ms| (ms, 0)));
                }
                HistoryBuffEdge::Removed => state.set_off(at),
                HistoryBuffEdge::LayerChanged => {}
            }
        }
        let end = (self.end_ms, 0);
        let mut holders = BTreeMap::<BuffKey, Vec<Vec<Span>>>::new();
        for ((entity, id), state) in states {
            let key = BuffKey {
                owner: owners[&entity],
                id,
            };
            if state.on_since_ms.is_some() && state.expires_hint_ms.is_none_or(|hint| hint > end) {
                self.open_buffs.insert(key);
            }
            let spans = state.finish(end);
            if !spans.is_empty() {
                holders.entry(key).or_default().push(spans);
            }
        }
        self.buffs = holders
            .into_iter()
            .map(|(key, mut lists)| {
                let spans = if lists.len() == 1 {
                    lists.swap_remove(0)
                } else {
                    sweep(lists.iter().map(Vec::as_slice), 1)
                };
                (key, spans)
            })
            .collect();
        let owning = self
            .buffs
            .keys()
            .map(|key| key.owner)
            .collect::<BTreeSet<_>>();
        let mut spec_members = BTreeMap::<i32, Vec<i64>>::new();
        for (&entity, &owner) in &owners {
            if let BuffOwner::Spec(spec) = owner
                && owning.contains(&owner)
            {
                spec_members.entry(spec).or_default().push(entity);
            }
        }
        self.spec_members = spec_members
            .into_iter()
            .map(|(spec, ids)| (spec, ids.into_boxed_slice()))
            .collect();
    }

    /// Index range of the hits inside `span`.
    pub(super) fn hit_range(&self, span: &Span) -> std::ops::Range<usize> {
        let first = self.hits.partition_point(|hit| hit.at < span.start);
        let last = self.hits.partition_point(|hit| hit.at < span.end);
        first..last.max(first)
    }
}

/// Pairs each completion with the earliest open start of the same skill,
/// mirroring the entity layer's live skill durations.
fn pair_cast_rounds(mut edges: Vec<(Time, HistoryTrackedCast)>) -> BTreeMap<i32, Vec<Round>> {
    edges.sort_by_key(|(at, _)| *at);
    let mut rounds = BTreeMap::<i32, Vec<Round>>::new();
    let mut open = BTreeMap::<i32, VecDeque<usize>>::new();
    for (at, cast) in edges {
        let skill_rounds = rounds.entry(cast.skill_id).or_default();
        let pending = open.entry(cast.skill_id).or_default();
        match cast.edge {
            TrackedCastEdge::Started => {
                pending.push_back(skill_rounds.len());
                skill_rounds.push(Round::new(at, None));
            }
            // A completion without a start began before the segment.
            TrackedCastEdge::Completed => {
                if let Some(index) = pending.pop_front() {
                    let round = &mut skill_rounds[index];
                    round.end = Some(at);
                    round.incomplete = false;
                }
            }
        }
    }
    rounds.retain(|_, rounds| !rounds.is_empty());
    rounds
}

fn index_fantasies(releases: Vec<(Time, i32)>) -> BTreeMap<i32, Vec<Time>> {
    let mut fantasies = BTreeMap::<i32, Vec<Time>>::new();
    for (at, skill) in releases {
        fantasies.entry(skill).or_default().push(at);
    }
    for times in fantasies.values_mut() {
        times.sort_unstable();
        // Multiple summons can report the same release. Its earliest sequence
        // decides which hits and buff applications belong to the round.
        times.dedup_by_key(|time| time.0);
    }
    fantasies
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::live::projections::combat::accumulator::CombatMetric;

    pub(in crate::database::history_query::burst) fn hit(
        ms: u64,
        sequence: u64,
        actor: i64,
        amount: u128,
    ) -> Hit {
        Hit {
            at: (ms, sequence),
            fact: CombatHitFact {
                metric: CombatMetric::Damage,
                actor_entity_id: actor,
                source_entity_id: Some(actor),
                target_entity_id: 2,
                source_monster_id: None,
                target_monster_id: Some(2),
                target_is_boss: false,
                skill_key: 7,
                base_skill_id: Some(7),
                amount,
                effective_amount: 0,
                has_loss_breakdown: false,
                hp_loss: 0,
                shield_loss: 0,
                flags: Default::default(),
                property: None,
                damage_mode: None,
            },
        }
    }

    pub(in crate::database::history_query::burst) fn buff(
        id: i32,
        ms: u64,
        sequence: u64,
        edge: HistoryBuffEdge,
    ) -> (Time, HistoryBuff) {
        (
            (ms, sequence),
            HistoryBuff {
                entity_id: 1,
                base_id: id,
                edge,
                layer: 1,
                expires_offset_ms: None,
            },
        )
    }

    pub(in crate::database::history_query::burst) fn started(
        skill: i32,
        ms: u64,
        sequence: u64,
    ) -> (Time, HistoryTrackedCast) {
        (
            (ms, sequence),
            HistoryTrackedCast {
                caster_entity_id: 1,
                skill_id: skill,
                edge: TrackedCastEdge::Started,
            },
        )
    }

    pub(in crate::database::history_query::burst) fn completed(
        skill: i32,
        ms: u64,
        sequence: u64,
    ) -> (Time, HistoryTrackedCast) {
        (
            (ms, sequence),
            HistoryTrackedCast {
                caster_entity_id: 1,
                skill_id: skill,
                edge: TrackedCastEdge::Completed,
            },
        )
    }

    /// Prepared facts for local player 1.
    pub(in crate::database::history_query::burst) fn prepared(raw: RawFacts) -> PreparedBurst {
        PreparedBurst::index(raw, Some(1), BTreeMap::new(), BTreeMap::new())
    }

    /// A buff edge on `entity` (the plain [`buff`] helper is on player 1).
    pub(in crate::database::history_query::burst) fn buff_on(
        entity: i64,
        id: i32,
        ms: u64,
        sequence: u64,
        edge: HistoryBuffEdge,
    ) -> (Time, HistoryBuff) {
        let (at, mut buff) = buff(id, ms, sequence, edge);
        buff.entity_id = entity;
        (at, buff)
    }

    /// Prepared facts for local player 1 with these `(entity, spec)` players
    /// recorded; every one of them is on the damage board.
    pub(in crate::database::history_query::burst) fn prepared_with_specs(
        mut raw: RawFacts,
        specs: &[(i64, i32)],
    ) -> PreparedBurst {
        let contexts = specs
            .iter()
            .map(|&(entity_id, spec)| {
                raw.members.insert(entity_id);
                let context = HistoryEntityContext {
                    entity_id,
                    display_uid: entity_id,
                    name: None,
                    class_id: None,
                    class_spec: Some(spec),
                    ability_score: None,
                    season_strength: None,
                    duty_id: None,
                    monster_id: None,
                };
                (entity_id, context)
            })
            .collect();
        PreparedBurst::index(raw, Some(1), BTreeMap::new(), contexts)
    }

    fn key(owner: BuffOwner, id: i32) -> BuffKey {
        BuffKey { owner, id }
    }

    #[test]
    fn teammates_of_one_spec_share_a_union_and_bystanders_are_ignored() {
        let facts = prepared_with_specs(
            RawFacts {
                end_ms: 100,
                buff_edges: vec![
                    buff_on(2, 5, 10, 0, HistoryBuffEdge::Applied),
                    buff_on(2, 5, 30, 1, HistoryBuffEdge::Removed),
                    buff_on(3, 5, 20, 2, HistoryBuffEdge::Applied),
                    buff_on(3, 5, 40, 3, HistoryBuffEdge::Removed),
                    buff_on(3, 5, 90, 4, HistoryBuffEdge::Applied),
                    // Not on the damage board.
                    buff_on(9, 5, 0, 5, HistoryBuffEdge::Applied),
                    // On the board but with no known spec.
                    buff_on(4, 5, 0, 6, HistoryBuffEdge::Applied),
                ],
                members: BTreeSet::from([4]),
                ..RawFacts::default()
            },
            &[(2, 30), (3, 30)],
        );
        let spec = key(BuffOwner::Spec(30), 5);
        assert_eq!(
            facts.buffs.keys().copied().collect::<Vec<_>>(),
            [spec],
            "one key for both teammates, none for the bystanders"
        );
        assert_eq!(facts.buffs[&spec], [(10, 0)..(40, 3), (90, 4)..(100, 0)]);
        assert!(facts.open_buffs.contains(&spec));
        assert_eq!(&*facts.spec_members[&30], [2, 3]);
    }

    #[test]
    fn the_local_player_is_never_a_spec_owner() {
        let facts = prepared_with_specs(
            RawFacts {
                end_ms: 100,
                buff_edges: vec![
                    buff(5, 10, 0, HistoryBuffEdge::Applied),
                    buff_on(2, 5, 50, 1, HistoryBuffEdge::Applied),
                ],
                ..RawFacts::default()
            },
            &[(1, 30), (2, 30)],
        );
        assert_eq!(facts.buffs[&key(BuffOwner::Local, 5)], [(10, 0)..(100, 0)]);
        assert_eq!(
            facts.buffs[&key(BuffOwner::Spec(30), 5)],
            [(50, 1)..(100, 0)]
        );
        assert_eq!(&*facts.spec_members[&30], [2]);
    }

    #[test]
    fn completions_pair_with_the_earliest_open_start_of_the_same_skill() {
        let facts = prepared(RawFacts {
            end_ms: 100,
            cast_edges: vec![
                started(7, 10, 0),
                started(7, 15, 1),
                completed(7, 20, 2),
                started(7, 30, 3),
                completed(7, 35, 4),
                completed(9, 40, 5),
            ],
            ..RawFacts::default()
        });
        let rounds = &facts.cast_rounds[&7];
        assert_eq!(
            rounds.iter().map(|round| round.end).collect::<Vec<_>>(),
            [Some((20, 2)), Some((35, 4)), None],
            "the second start takes the second completion, the third stays open"
        );
        assert!(!rounds[0].incomplete && !rounds[1].incomplete && rounds[2].incomplete);
        assert!(
            !facts.cast_rounds.contains_key(&9),
            "a completion without a start (cast before the segment) is dropped"
        );
    }

    #[test]
    fn damage_dealers_are_indexed_per_target() {
        let mut other = hit(12, 1, 3, 5);
        other.fact.target_entity_id = 4;
        let facts = prepared(RawFacts {
            end_ms: 100,
            hits: vec![hit(11, 0, 1, 5), other, hit(13, 2, 2, 5)],
            ..RawFacts::default()
        });
        assert_eq!(facts.members_by_target[&2], BTreeSet::from([1, 2]));
        assert_eq!(facts.members_by_target[&4], BTreeSet::from([3]));
    }

    #[test]
    fn simultaneous_fantasy_summons_keep_the_earliest_sequence() {
        let facts = prepared(RawFacts {
            fantasies: vec![
                ((1000, 6), 8),
                ((1001, 8), 8),
                ((1000, 2), 8),
                ((1000, 3), 9),
            ],
            ..RawFacts::default()
        });
        assert_eq!(facts.fantasies[&8], [(1000, 2), (1001, 8)]);
        assert_eq!(facts.fantasies[&9], [(1000, 3)]);
    }
}
