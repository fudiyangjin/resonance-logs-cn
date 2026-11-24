//! On-demand review of a local burst rotation against the history damage board.
//!
//! - [`cache`]: the SQL half ([`load_burst`], run on the database actor) and
//!   the single-slot cache of the last prepared encounter (Tauri state).
//! - [`prepare`]: decodes one encounter once into request-independent indexes.
//! - [`rounds`]: round boundaries per burst source, and buff presence sweeps.
//! - [`review`]: answers one panel request from those indexes.

mod cache;
mod prepare;
mod review;
mod rounds;

pub use cache::BurstReviewCache;
pub(in crate::database) use cache::{BurstLoad, BurstVersion, load_burst};

use std::collections::BTreeMap;
use std::num::NonZeroU32;
use std::ops::Range;

use serde::{Deserialize, Serialize};

use super::EncounterEntityData;
use crate::live::projections::combat::accumulator::CombatHitFact;

/// Offset plus sequence: the sequence orders frames captured in the same
/// millisecond. Inferred boundaries (an expiry, a fixed duration) use
/// sequence 0, so they fall before every event of that millisecond.
type Time = (u64, u64);
type Span = Range<Time>;
/// A fantasy round lasts this long unless the panel remembers a length.
const DEFAULT_FANTASY_ROUND_MS: NonZeroU32 = NonZeroU32::new(10_000).unwrap();

/// Whose buff: the local player, or any teammate of a class spec. Teammates
/// are named by spec so a remembered choice carries over to other parties.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize, specta::Type,
)]
#[serde(rename_all = "camelCase")]
pub enum BuffOwner {
    Local,
    /// Present while any damage-board teammate of this spec (never the local
    /// player) has the buff.
    Spec(i32),
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize, specta::Type,
)]
#[serde(rename_all = "camelCase")]
pub struct BuffKey {
    pub owner: BuffOwner,
    pub id: i32,
}

/// Ordered casts, then buffs (local first, then by spec), then fantasies.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize, specta::Type,
)]
#[serde(rename_all = "camelCase")]
pub enum BurstSource {
    Cast(i32),
    Buff(BuffKey),
    Fantasy(i32),
}

#[derive(Debug, Clone, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstRequest {
    /// `None` (or a source this encounter lacks) selects the first source.
    pub source: Option<BurstSource>,
    /// Remembered round length per fantasy skill id; others last
    /// [`DEFAULT_FANTASY_ROUND_MS`].
    pub fantasy_round_ms: BTreeMap<i32, NonZeroU32>,
    /// Damage target entity id (decimal string, ids exceed 2^53).
    pub target: Option<String>,
    pub round_index: usize,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstRound {
    start_ms: u64,
    end_ms: Option<u64>,
    /// The end was never recorded, or the encounter ended first.
    incomplete: bool,
}

/// How long one buff was present within the selected round.
#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstBuffCoverage {
    pub key: BuffKey,
    pub round_ms: u64,
}

/// The teammates behind a [`BuffOwner::Spec`] in this encounter.
#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstBuffOwner {
    spec: i32,
    /// Decimal entity ids (they exceed 2^53).
    entity_ids: Vec<String>,
}

#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstWindowData {
    entities: Vec<EncounterEntityData>,
    elapsed_ms: u64,
}

#[derive(Debug, Default, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BurstReview {
    /// Every recorded buff present in the selected round (in [`BuffKey`]
    /// order) except the source; empty when the round has no end.
    buff_coverage: Vec<BurstBuffCoverage>,
    sources: Vec<BurstSource>,
    /// The source actually reviewed.
    source: Option<BurstSource>,
    /// The round length used when the source is a fantasy.
    fantasy_round_ms: Option<u32>,
    /// Who each spec owner among the recorded buffs is.
    buff_owners: Vec<BurstBuffOwner>,
    rounds: Vec<BurstRound>,
    selected: usize,
    /// The selected round's team board; `None` when it has no end.
    window: Option<BurstWindowData>,
}

#[derive(Debug, Clone)]
struct Hit {
    at: Time,
    fact: CombatHitFact,
}

/// One burst window. A cast round lacks an end when its completion was
/// never recorded.
#[derive(Debug, Clone)]
struct Round {
    start: Time,
    end: Option<Time>,
    incomplete: bool,
}

impl Round {
    fn new(start: Time, end: Option<Time>) -> Self {
        Self {
            start,
            end,
            incomplete: end.is_none(),
        }
    }

    fn span(&self) -> Span {
        self.start..self.end.unwrap_or(self.start)
    }
}

/// Test entry: prepares a detail query the same way the cache does.
#[cfg(test)]
pub(in crate::database) fn project(
    query: super::EncounterDetailQuery,
    request: &BurstRequest,
) -> Result<BurstReview, super::HistoryQueryError> {
    let Some(projection) = query.projection else {
        return Ok(BurstReview::default());
    };
    let version = BurstVersion {
        descriptor: query.descriptor,
        local_player_id: query.summary.local_player_id,
        timeline_end_ms_exclusive: query.timeline_end_ms_exclusive,
        last_sequence: i64::try_from(projection.last_sequence).unwrap_or(i64::MAX),
        projection_quality_flags: projection.quality_flags,
    };
    prepare::PreparedBurst::from_inputs(cache::BurstInputs {
        version,
        projection,
        chunks: query.chunks,
    })?
    .review(request)
}
