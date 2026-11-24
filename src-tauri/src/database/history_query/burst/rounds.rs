//! Round boundaries per burst source, and buff presence sweeps (teammate
//! unions).

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::num::NonZeroU32;

use super::prepare::PreparedBurst;
use super::{BurstSource, Round, Span, Time};

impl PreparedBurst {
    /// Every source this encounter can review, in [`BurstSource`] order.
    pub(super) fn sources(&self) -> Vec<BurstSource> {
        let casts = self.cast_rounds.keys().map(|&id| BurstSource::Cast(id));
        let buffs = self.buffs.keys().map(|&key| BurstSource::Buff(key));
        let fantasies = self.fantasies.keys().map(|&id| BurstSource::Fantasy(id));
        casts.chain(buffs).chain(fantasies).collect()
    }

    /// `fantasy_ms` only applies to a fantasy source.
    pub(super) fn rounds(&self, source: BurstSource, fantasy_ms: NonZeroU32) -> Cow<'_, [Round]> {
        match source {
            BurstSource::Cast(id) => {
                Cow::Borrowed(self.cast_rounds.get(&id).map_or(&[][..], Vec::as_slice))
            }
            BurstSource::Buff(key) => {
                let end = (self.end_ms, 0);
                let still_open = self.open_buffs.contains(&key);
                self.buffs
                    .get(&key)
                    .into_iter()
                    .flatten()
                    .map(|span| Round {
                        incomplete: still_open && span.end == end,
                        ..Round::new(span.start, Some(span.end))
                    })
                    .collect()
            }
            BurstSource::Fantasy(id) => self
                .fantasies
                .get(&id)
                .into_iter()
                .flatten()
                .map(|&start| self.fantasy_round(start, fantasy_ms))
                .collect(),
        }
    }

    /// A fantasy round lasts `ms`; one cut short by the encounter end is
    /// incomplete.
    fn fantasy_round(&self, start: Time, ms: NonZeroU32) -> Round {
        let limit = (self.end_ms, 0);
        let end = (start.0.saturating_add(u64::from(ms.get())), 0);
        Round {
            incomplete: end > limit,
            ..Round::new(start, Some(end.min(limit)))
        }
    }
}

/// Disjoint spans covered by at least `required` of `lists`. Each list must
/// hold disjoint spans; touching results merge.
pub(super) fn sweep<'a>(lists: impl IntoIterator<Item = &'a [Span]>, required: usize) -> Vec<Span> {
    debug_assert!(required > 0);
    let required = i64::try_from(required).unwrap_or(i64::MAX);
    let mut changes = BTreeMap::<Time, i64>::new();
    for span in lists.into_iter().flatten() {
        *changes.entry(span.start).or_default() += 1;
        *changes.entry(span.end).or_default() -= 1;
    }
    let mut count = 0;
    let mut start = (0, 0);
    let mut spans = Vec::new();
    for (time, delta) in changes {
        let before = count;
        count += delta;
        if before < required && count >= required {
            start = time;
        }
        if before >= required && count < required {
            spans.push(start..time);
        }
    }
    spans
}

#[cfg(test)]
mod tests {
    use super::super::prepare::RawFacts;
    use super::super::prepare::tests::{buff, prepared};
    use super::super::{BuffKey, BuffOwner};
    use super::*;
    use crate::database::history_codec::HistoryBuffEdge::{Applied, Removed};

    fn ms(value: u32) -> NonZeroU32 {
        NonZeroU32::new(value).unwrap()
    }

    fn local(id: i32) -> BuffKey {
        BuffKey {
            owner: BuffOwner::Local,
            id,
        }
    }

    #[test]
    fn fantasy_rounds_last_the_given_length_and_stop_at_the_encounter_end() {
        let facts = prepared(RawFacts {
            end_ms: 9000,
            fantasies: vec![((1000, 1), 8), ((5000, 5), 8)],
            ..RawFacts::default()
        });
        let rounds = facts.rounds(BurstSource::Fantasy(8), ms(3000));
        assert_eq!(rounds[0].end, Some((4000, 0)));
        assert!(!rounds[0].incomplete);
        let long = facts.rounds(BurstSource::Fantasy(8), ms(5000));
        assert_eq!(long[1].end, Some((9000, 0)), "clamped to the end");
        assert!(long[1].incomplete);
    }

    #[test]
    fn a_buff_present_at_the_end_marks_its_last_round_incomplete() {
        let facts = prepared(RawFacts {
            end_ms: 100,
            buff_edges: vec![
                buff(3, 10, 0, Applied),
                buff(3, 20, 1, Removed),
                buff(3, 50, 2, Applied),
            ],
            ..RawFacts::default()
        });
        let rounds = facts.rounds(BurstSource::Buff(local(3)), ms(1));
        assert_eq!(rounds.len(), 2);
        assert!(!rounds[0].incomplete && rounds[1].incomplete);
        assert_eq!(rounds[1].end, Some((100, 0)));
    }

    #[test]
    fn sources_are_ordered_casts_then_buffs_then_fantasies() {
        use super::super::prepare::tests::started;
        let facts = prepared(RawFacts {
            end_ms: 100,
            cast_edges: vec![started(9, 1, 0)],
            buff_edges: vec![buff(5, 1, 1, Applied), buff(-2, 1, 2, Applied)],
            fantasies: vec![((1, 3), 4)],
            ..RawFacts::default()
        });
        assert_eq!(
            facts.sources(),
            [
                BurstSource::Cast(9),
                BurstSource::Buff(local(-2)),
                BurstSource::Buff(local(5)),
                BurstSource::Fantasy(4)
            ]
        );
    }

    #[test]
    fn sweep_merges_touching_spans_and_counts_overlaps() {
        let a = [(0, 0)..(10, 0), (20, 0)..(30, 0)];
        let b = [(10, 0)..(15, 0), (25, 0)..(40, 0)];
        assert_eq!(
            sweep([&a[..], &b[..]], 1),
            [(0, 0)..(15, 0), (20, 0)..(40, 0)]
        );
        assert_eq!(sweep([&a[..], &b[..]], 2), [(25, 0)..(30, 0)]);
    }
}
