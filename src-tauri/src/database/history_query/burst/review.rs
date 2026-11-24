//! Answers one panel request from a prepared encounter.

use std::collections::BTreeSet;

use super::prepare::PreparedBurst;
use super::{
    BuffKey, BurstBuffCoverage, BurstBuffOwner, BurstRequest, BurstReview, BurstRound, BurstSource,
    BurstWindowData, DEFAULT_FANTASY_ROUND_MS, Hit, Span,
};
use crate::database::history_query::{EntityIdentity, HistoryQueryError, history_entity_data};
use crate::live::projections::combat::accumulator::CombatAccumulator;

static NO_MEMBERS: BTreeSet<i64> = BTreeSet::new();

impl PreparedBurst {
    pub(in crate::database) fn review(
        &self,
        request: &BurstRequest,
    ) -> Result<BurstReview, HistoryQueryError> {
        if self.local.is_none() {
            return Ok(BurstReview::default());
        }
        let target = request
            .target
            .as_deref()
            .map(|text| {
                text.parse::<i64>()
                    .map_err(|_| HistoryQueryError::InvalidTarget(text.to_owned()))
            })
            .transpose()?;
        let sources = self.sources();
        let source = request
            .source
            .filter(|source| sources.contains(source))
            .or_else(|| sources.first().copied());
        let fantasy_ms = match source {
            Some(BurstSource::Fantasy(id)) => request
                .fantasy_round_ms
                .get(&id)
                .copied()
                .unwrap_or(DEFAULT_FANTASY_ROUND_MS),
            _ => DEFAULT_FANTASY_ROUND_MS,
        };
        let mut out = BurstReview {
            sources,
            source,
            fantasy_round_ms: matches!(source, Some(BurstSource::Fantasy(_)))
                .then_some(fantasy_ms.get()),
            buff_owners: self
                .spec_members
                .iter()
                .map(|(&spec, ids)| BurstBuffOwner {
                    spec,
                    entity_ids: ids.iter().map(ToString::to_string).collect(),
                })
                .collect(),
            ..BurstReview::default()
        };
        let Some(source) = source else {
            return Ok(out);
        };
        let rounds = self.rounds(source, fantasy_ms);
        out.selected = request.round_index.min(rounds.len().saturating_sub(1));
        if let Some(selected) = rounds.get(out.selected)
            && selected.end.is_some()
        {
            let span = selected.span();
            let source_buff = match source {
                BurstSource::Buff(key) => Some(key),
                BurstSource::Cast(_) | BurstSource::Fantasy(_) => None,
            };
            out.buff_coverage = self.buff_coverage(&span, source_buff);
            let members = target.map_or(&self.members, |id| {
                self.members_by_target.get(&id).unwrap_or(&NO_MEMBERS)
            });
            // A cast's window ends at its completion.
            out.window = Some(self.rank_team(&span, members, target));
        }
        out.rounds = rounds
            .iter()
            .map(|round| BurstRound {
                start_ms: round.start.0,
                end_ms: round.end.map(|end| end.0),
                incomplete: round.incomplete,
            })
            .collect();
        Ok(out)
    }

    /// Every recorded buff present in `round` except the source (which
    /// covers its own round whole).
    fn buff_coverage(&self, round: &Span, source: Option<BuffKey>) -> Vec<BurstBuffCoverage> {
        self.buffs
            .iter()
            .filter(|&(&key, _)| Some(key) != source)
            .map(|(&key, spans)| BurstBuffCoverage {
                key,
                round_ms: present_ms(spans, round),
            })
            .filter(|entry| entry.round_ms > 0)
            .collect()
    }

    /// Everyone's damage inside `window`, as history board rows.
    fn rank_team(
        &self,
        window: &Span,
        members: &BTreeSet<i64>,
        target: Option<i64>,
    ) -> BurstWindowData {
        let mut combat = CombatAccumulator::default();
        for hit in &self.hits[self.hit_range(window)] {
            if on_target(hit, target) {
                combat.apply(&hit.fact);
            }
        }
        let entities = members
            .iter()
            .map(|&id| {
                let stats = combat.entities.get(&id);
                let identity =
                    self.identities.get(&id).cloned().unwrap_or_else(|| {
                        EntityIdentity::infer(id, self.contexts.get(&id), stats)
                    });
                history_entity_data(id, identity, stats, &self.contexts, Vec::new())
            })
            .collect();
        BurstWindowData {
            entities,
            elapsed_ms: window.end.0.saturating_sub(window.start.0),
        }
    }
}

fn on_target(hit: &Hit, target: Option<i64>) -> bool {
    target.is_none_or(|id| id == hit.fact.target_entity_id)
}

/// Milliseconds of `spans` (sorted, disjoint) inside `within`.
fn present_ms(spans: &[Span], within: &Span) -> u64 {
    let first = spans.partition_point(|span| span.end <= within.start);
    spans[first..]
        .iter()
        .take_while(|span| span.start < within.end)
        .fold(0, |total: u64, span| {
            let part = (span.end.min(within.end).0).saturating_sub(span.start.max(within.start).0);
            total.saturating_add(part)
        })
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::num::NonZeroU32;

    use super::super::prepare::RawFacts;
    use super::super::prepare::tests::{
        buff, buff_on, completed, hit, prepared, prepared_with_specs, started,
    };
    use super::super::{BuffOwner, BurstSource};
    use super::*;
    use crate::database::history_codec::HistoryBuffEdge::{Applied, Refreshed, Removed};
    use crate::live::projections::combat::accumulator::CombatHitFlags;

    fn local(id: i32) -> BuffKey {
        BuffKey {
            owner: BuffOwner::Local,
            id,
        }
    }

    fn request(source: BurstSource) -> BurstRequest {
        BurstRequest {
            source: Some(source),
            fantasy_round_ms: BTreeMap::new(),
            target: None,
            round_index: 0,
        }
    }

    fn review(raw: RawFacts, request: &BurstRequest) -> BurstReview {
        prepared(raw).review(request).unwrap()
    }

    /// The team board's damage.
    fn team_damage(window: &BurstWindowData) -> u128 {
        window
            .entities
            .iter()
            .map(|entity| entity.totals.damage.parse::<u128>().unwrap())
            .sum()
    }

    fn buff_rows(result: &BurstReview) -> Vec<(BuffKey, u64)> {
        result
            .buff_coverage
            .iter()
            .map(|row| (row.key, row.round_ms))
            .collect()
    }

    fn denominators_facts() -> RawFacts {
        RawFacts {
            end_ms: 50000,
            hits: vec![
                hit(41500, 5, 1, 400000),
                hit(43000, 8, 1, 600000),
                hit(43001, 9, 2, 1200000),
                hit(43002, 10, 3, 750000),
                hit(43003, 11, 4, 450000),
            ],
            members: BTreeSet::from([1, 2, 3, 4]),
            buff_edges: vec![
                buff(99, 40000, 0, Removed),
                buff(1, 41000, 1, Applied),
                buff(1, 42500, 7, Refreshed),
                buff(1, 49000, 20, Removed),
                buff(2, 40000, 0, Applied),
                buff(2, 45000, 17, Removed),
                buff(3, 42000, 6, Applied),
                buff(3, 48000, 18, Removed),
            ],
            cast_edges: vec![started(7, 41500, 3), completed(7, 46000, 16)],
            fantasies: vec![((40000, 0), 8)],
        }
    }

    #[test]
    fn the_team_board_covers_the_whole_round() {
        let result = review(denominators_facts(), &request(BurstSource::Buff(local(1))));
        assert_eq!(result.rounds.len(), 1);
        assert!(!result.sources.contains(&BurstSource::Buff(local(99))));
        let window = result.window.as_ref().unwrap();
        assert_eq!(team_damage(window), 3_400_000);
        assert_eq!(window.elapsed_ms, 8000);
        let local = window
            .entities
            .iter()
            .find(|entity| entity.entity_id == "1")
            .unwrap();
        assert_eq!(local.totals.damage, "1000000");
        assert_eq!(local.skills[0].stats.total, "1000000");
    }

    #[test]
    fn round_coverage_lists_present_buffs_except_the_source() {
        let mut facts = denominators_facts();
        facts
            .buff_edges
            .extend([buff(5, 100, 0, Applied), buff(5, 200, 1, Removed)]);
        let result = review(facts, &request(BurstSource::Buff(local(1))));
        assert_eq!(
            buff_rows(&result),
            [(local(2), 4000), (local(3), 6000)],
            "absent buffs and the source itself are left out"
        );
    }

    #[test]
    fn equal_millisecond_edges_keep_sequence_in_round_coverage() {
        let result = review(
            RawFacts {
                end_ms: 50,
                hits: vec![
                    hit(20, 2, 1, 1),
                    hit(20, 4, 1, 2),
                    hit(20, 6, 1, 4),
                    hit(32, 9, 1, 8),
                ],
                buff_edges: vec![
                    buff(1, 10, 1, Applied),
                    buff(2, 20, 3, Applied),
                    buff(2, 20, 5, Removed),
                    buff(2, 30, 7, Applied),
                    buff(2, 35, 10, Removed),
                ],
                members: BTreeSet::from([1]),
                ..RawFacts::default()
            },
            &request(BurstSource::Buff(local(1))),
        );
        assert_eq!(team_damage(&result.window.unwrap()), 15);
        assert_eq!(
            result.buff_coverage[0].round_ms, 5,
            "the zero-length span inside one millisecond adds nothing"
        );
    }

    #[test]
    fn a_cast_window_ends_at_its_completion() {
        let result = review(
            RawFacts {
                end_ms: 4000,
                cast_edges: vec![
                    started(7, 1000, 1),
                    completed(7, 2000, 3),
                    started(7, 2150, 5),
                    completed(7, 3000, 8),
                ],
                hits: vec![
                    hit(1500, 2, 1, 30),
                    hit(1600, 9, 1, 70),
                    hit(2100, 4, 1, 10),
                ],
                members: BTreeSet::from([1]),
                ..RawFacts::default()
            },
            &request(BurstSource::Cast(7)),
        );
        assert_eq!(team_damage(&result.window.unwrap()), 100);
        assert!(result.rounds.iter().all(|round| !round.incomplete));
    }

    #[test]
    fn multi_summon_fantasy_uses_one_round_and_the_first_sequence() {
        let mut req = request(BurstSource::Fantasy(8));
        req.fantasy_round_ms = BTreeMap::from([(8, NonZeroU32::new(500).unwrap())]);
        let result = review(
            RawFacts {
                end_ms: 2000,
                fantasies: vec![
                    ((1000, 6), 8),
                    ((1001, 8), 8),
                    ((1000, 2), 8),
                    ((1000, 3), 9),
                ],
                hits: vec![hit(1000, 1, 1, 20), hit(1000, 5, 1, 80)],
                members: BTreeSet::from([1]),
                ..RawFacts::default()
            },
            &req,
        );
        assert_eq!(result.fantasy_round_ms, Some(500));
        assert_eq!(result.rounds.len(), 2);
        assert_eq!(result.rounds[0].end_ms, Some(1500));
        assert_eq!(
            team_damage(result.window.as_ref().unwrap()),
            80,
            "the round starts at the first summon's sequence"
        );
        assert_eq!(result.rounds[1].start_ms, 1001);
        assert!(result.sources.contains(&BurstSource::Fantasy(9)));
    }

    #[test]
    fn fantasies_without_a_remembered_length_use_the_default() {
        let mut req = request(BurstSource::Fantasy(9));
        req.fantasy_round_ms = BTreeMap::from([(8, NonZeroU32::new(500).unwrap())]);
        let result = review(
            RawFacts {
                end_ms: 60_000,
                fantasies: vec![((1000, 1), 9)],
                ..RawFacts::default()
            },
            &req,
        );
        assert_eq!(
            result.fantasy_round_ms,
            Some(DEFAULT_FANTASY_ROUND_MS.get())
        );
        assert_eq!(
            result.rounds[0].end_ms,
            Some(1000 + u64::from(DEFAULT_FANTASY_ROUND_MS.get()))
        );
        let cast = review(
            RawFacts {
                end_ms: 100,
                cast_edges: vec![started(7, 10, 0)],
                ..RawFacts::default()
            },
            &request(BurstSource::Cast(7)),
        );
        assert_eq!(cast.fantasy_round_ms, None, "only echoed for a fantasy");
    }

    #[test]
    fn teammate_buffs_by_spec_combine_with_local_buffs() {
        let facts = prepared_with_specs(
            RawFacts {
                end_ms: 100,
                hits: vec![hit(15, 0, 1, 10), hit(25, 1, 1, 20), hit(35, 2, 1, 40)],
                buff_edges: vec![
                    buff(1, 0, 0, Applied),
                    buff(1, 30, 3, Removed),
                    buff_on(2, 4, 20, 1, Applied),
                    buff_on(2, 4, 60, 4, Removed),
                ],
                ..RawFacts::default()
            },
            &[(2, 30)],
        );
        let teammate = BuffKey {
            owner: BuffOwner::Spec(30),
            id: 4,
        };
        let result = facts.review(&request(BurstSource::Buff(teammate))).unwrap();
        assert!(result.sources.contains(&BurstSource::Buff(local(1))));
        assert_eq!(result.buff_owners.len(), 1);
        assert_eq!(result.buff_owners[0].spec, 30);
        assert_eq!(result.buff_owners[0].entity_ids, ["2"]);
        assert_eq!(
            buff_rows(&result),
            [(local(1), 10)],
            "the local buff overlaps the teammate's from 20 to 30"
        );
    }

    #[test]
    fn present_ms_clips_to_the_round() {
        let spans = [(0, 0)..(10, 0), (20, 1)..(30, 0), (40, 0)..(50, 0)];
        assert_eq!(present_ms(&spans, &((5, 0)..(45, 0))), 5 + 10 + 5);
        assert_eq!(present_ms(&spans, &((10, 0)..(20, 0))), 0);
        assert_eq!(present_ms(&[], &((0, 0)..(9, 0))), 0);
    }

    #[test]
    fn overlapping_different_casts_keep_independent_rounds() {
        let result = review(
            RawFacts {
                end_ms: 100,
                cast_edges: vec![
                    started(7, 0, 0),
                    completed(7, 20, 2),
                    started(8, 5, 1),
                    completed(8, 25, 3),
                ],
                ..RawFacts::default()
            },
            &request(BurstSource::Cast(7)),
        );
        assert_eq!(result.rounds.len(), 1);
        assert_eq!(result.rounds[0].end_ms, Some(20));
        assert!(result.sources.contains(&BurstSource::Cast(8)));
    }

    #[test]
    fn an_open_cast_round_has_no_team_window() {
        let result = review(
            RawFacts {
                end_ms: 100,
                cast_edges: vec![started(7, 10, 0)],
                members: BTreeSet::from([1]),
                ..RawFacts::default()
            },
            &request(BurstSource::Cast(7)),
        );
        assert!(result.rounds[0].incomplete && result.rounds[0].end_ms.is_none());
        assert!(result.window.is_none() && result.buff_coverage.is_empty());
    }

    #[test]
    fn retargeting_reuses_prepared_facts_with_full_dps_statistics() {
        let mut critical = hit(10, 1, 1, 100);
        critical.fact.flags = CombatHitFlags::from_bits(CombatHitFlags::CRITICAL);
        critical.fact.target_is_boss = true;
        let mut other_target = hit(20, 2, 1, 200);
        other_target.fact.target_entity_id = 3;
        let mut lucky = hit(30, 3, 2, 50);
        lucky.fact.flags = CombatHitFlags::from_bits(CombatHitFlags::ATTACKER_LUCKY);
        let facts = prepared(RawFacts {
            end_ms: 100,
            cast_edges: vec![started(7, 0, 0), completed(7, 100, 3)],
            hits: vec![critical, other_target, lucky],
            members: BTreeSet::from([1, 2]),
            ..RawFacts::default()
        });
        let mut req = request(BurstSource::Cast(7));
        req.target = Some("2".into());
        let window = facts.review(&req).unwrap().window.unwrap();
        assert_eq!(team_damage(&window), 150);
        assert_eq!(window.elapsed_ms, 100);
        let local = window
            .entities
            .iter()
            .find(|entity| entity.entity_id == "1")
            .unwrap();
        assert_eq!(local.totals.damage, "100");
        assert_eq!(local.totals.boss_damage, "100");
        assert_eq!(local.skills[0].stats.hits, "1");
        assert_eq!(local.skills[0].stats.critical_hits, "1");
        assert!(local.skills[0].stats.extrema.is_some());
        assert_eq!(local.damage_targets[0].stats.total, "100");
        let teammate = window
            .entities
            .iter()
            .find(|entity| entity.entity_id == "2")
            .unwrap();
        assert_eq!(teammate.skills[0].stats.lucky_hits, "1");

        req.target = Some("3".into());
        let window = facts.review(&req).unwrap().window.unwrap();
        assert_eq!(team_damage(&window), 200);
        assert_eq!(window.entities.len(), 1);
        assert_eq!(window.entities[0].skills[0].stats.critical_hits, "0");

        req.target = None;
        assert_eq!(
            team_damage(&facts.review(&req).unwrap().window.unwrap()),
            350
        );

        req.target = Some("not a number".into());
        assert!(matches!(
            facts.review(&req),
            Err(HistoryQueryError::InvalidTarget(_))
        ));
    }
}
