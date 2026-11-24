//! Keeps the last reviewed encounter prepared between panel requests.
//!
//! The database actor only runs [`load_burst`] (SQL). Decoding and indexing
//! happen on the requesting worker, and the result lives in
//! [`BurstReviewCache`] (Tauri state), never on the actor.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use diesel::prelude::*;

use super::prepare::PreparedBurst;
use super::{BurstRequest, BurstReview};
use crate::database::event_journal::{
    EncounterHistoryDescriptor, EventJournalError, StoredHistoryChunk, StoredProjection,
    load_chunks_for_range, load_projection,
};
use crate::database::history_query::{HistoryQueryError, encounter_duration_ms};

/// Every stored value a prepared encounter depends on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(in crate::database) struct BurstVersion {
    pub(super) descriptor: EncounterHistoryDescriptor,
    pub(super) local_player_id: Option<i64>,
    pub(super) timeline_end_ms_exclusive: u64,
    pub(super) last_sequence: i64,
    pub(super) projection_quality_flags: i32,
}

/// Compressed rows of one encounter, read by the actor and decoded elsewhere.
pub(in crate::database) struct BurstInputs {
    pub(in crate::database) version: BurstVersion,
    pub(super) projection: StoredProjection,
    pub(super) chunks: Vec<StoredHistoryChunk>,
}

pub(in crate::database) enum BurstLoad {
    /// Not finalized yet (or recorded before projections existed).
    NoProjection,
    /// The caller's cached version is still current.
    Unchanged,
    Changed(BurstInputs),
}

/// Database-actor half: reads the version, and the blobs only when `cached`
/// is stale.
pub(in crate::database) fn load_burst(
    conn: &mut SqliteConnection,
    encounter_id: i32,
    cached: Option<&BurstVersion>,
) -> Result<BurstLoad, HistoryQueryError> {
    use crate::database::schema::{encounter_projection as p, encounters as e};

    let (started_at_ms, ended_at_ms, duration, local_player_id, quality_flags, projection) =
        e::table
            .left_join(p::table)
            .filter(e::id.eq(encounter_id))
            .select((
                e::started_at_ms,
                e::ended_at_ms,
                e::duration,
                e::local_player_id,
                e::quality_flags,
                (p::last_sequence, p::quality_flags).nullable(),
            ))
            .first::<(i64, Option<i64>, f64, Option<i64>, i32, Option<(i64, i32)>)>(conn)
            .map_err(EventJournalError::from)?;
    let Some((last_sequence, projection_quality_flags)) = projection else {
        return Ok(BurstLoad::NoProjection);
    };
    let version = BurstVersion {
        descriptor: EncounterHistoryDescriptor {
            encounter_id,
            started_at_ms,
            ended_at_ms,
            quality_flags,
        },
        local_player_id,
        timeline_end_ms_exclusive: encounter_duration_ms(duration, started_at_ms, ended_at_ms),
        last_sequence,
        projection_quality_flags,
    };
    if cached == Some(&version) {
        return Ok(BurstLoad::Unchanged);
    }
    let projection = load_projection(conn, encounter_id)?
        .ok_or(HistoryQueryError::MissingProjection(encounter_id))?;
    // Completions and buff removals may follow the final damaging hit.
    let chunks = load_chunks_for_range(conn, encounter_id, 0, i64::MAX as u64)?;
    Ok(BurstLoad::Changed(BurstInputs {
        version,
        projection,
        chunks,
    }))
}

struct CachedBurst {
    version: BurstVersion,
    prepared: Arc<PreparedBurst>,
}

/// Cheap-to-clone handle to one prepared encounter.
///
/// Two cold requests racing for the same encounter may each prepare it; the
/// panel keeps one request in flight, so that only wastes work, never
/// correctness.
#[derive(Clone, Default)]
pub struct BurstReviewCache(Arc<Mutex<Option<CachedBurst>>>);

impl BurstReviewCache {
    /// `load` asks the database actor for [`load_burst`] with the version
    /// this cache holds for `encounter_id`.
    pub(in crate::database) fn review(
        &self,
        encounter_id: i32,
        request: &BurstRequest,
        load: impl FnOnce(Option<BurstVersion>) -> Result<BurstLoad, HistoryQueryError>,
    ) -> Result<BurstReview, HistoryQueryError> {
        let cached = self
            .slot()
            .as_ref()
            .filter(|cached| cached.version.descriptor.encounter_id == encounter_id)
            .map(|cached| (cached.version.clone(), Arc::clone(&cached.prepared)));
        let (cached_version, cached_prepared) = cached.unzip();
        let prepared = match load(cached_version)? {
            BurstLoad::NoProjection => return Ok(BurstReview::default()),
            BurstLoad::Unchanged => cached_prepared.ok_or_else(|| {
                HistoryQueryError::Database(
                    "burst cache reported unchanged without a cached encounter".into(),
                )
            })?,
            BurstLoad::Changed(inputs) => {
                let version = inputs.version.clone();
                let prepared = Arc::new(PreparedBurst::from_inputs(inputs)?);
                *self.slot() = Some(CachedBurst {
                    version,
                    prepared: Arc::clone(&prepared),
                });
                prepared
            }
        };
        prepared.review(request)
    }

    /// Drops the prepared encounter once its panel closes.
    pub fn release(&self, encounter_id: i32) {
        let mut slot = self.slot();
        if slot
            .as_ref()
            .is_some_and(|cached| cached.version.descriptor.encounter_id == encounter_id)
        {
            *slot = None;
        }
    }

    fn slot(&self) -> MutexGuard<'_, Option<CachedBurst>> {
        // The slot is replaced whole, so a panic elsewhere cannot leave it torn.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::super::BurstSource;
    use super::*;
    use std::cell::Cell;

    fn version(encounter_id: i32, last_sequence: i64) -> BurstVersion {
        BurstVersion {
            descriptor: EncounterHistoryDescriptor {
                encounter_id,
                started_at_ms: 0,
                ended_at_ms: Some(100),
                quality_flags: 0,
            },
            local_player_id: Some(1),
            timeline_end_ms_exclusive: 100,
            last_sequence,
            projection_quality_flags: 0,
        }
    }

    fn request() -> BurstRequest {
        BurstRequest {
            source: Some(BurstSource::Cast(1)),
            fantasy_round_ms: Default::default(),
            target: None,
            round_index: 0,
        }
    }

    fn seed(cache: &BurstReviewCache, version: BurstVersion) -> Arc<PreparedBurst> {
        let prepared = Arc::new(PreparedBurst::default());
        *cache.slot() = Some(CachedBurst {
            version,
            prepared: Arc::clone(&prepared),
        });
        prepared
    }

    #[test]
    fn unchanged_versions_reuse_the_prepared_encounter() {
        let cache = BurstReviewCache::default();
        let prepared = seed(&cache, version(1, 5));
        let asked = Cell::new(None);
        cache
            .review(1, &request(), |cached| {
                asked.set(Some(cached));
                Ok(BurstLoad::Unchanged)
            })
            .unwrap();
        assert_eq!(asked.take(), Some(Some(version(1, 5))));
        let slot = cache.slot();
        assert!(Arc::ptr_eq(&slot.as_ref().unwrap().prepared, &prepared));
    }

    #[test]
    fn another_encounter_is_loaded_without_a_cached_version() {
        let cache = BurstReviewCache::default();
        seed(&cache, version(1, 5));
        let asked = Cell::new(None);
        let review = cache.review(2, &request(), |cached| {
            asked.set(Some(cached));
            Ok(BurstLoad::NoProjection)
        });
        assert!(review.is_ok());
        assert_eq!(asked.take(), Some(None));
    }

    #[test]
    fn unchanged_without_a_cached_encounter_is_an_error() {
        let cache = BurstReviewCache::default();
        assert!(
            cache
                .review(1, &request(), |_| Ok(BurstLoad::Unchanged))
                .is_err()
        );
    }

    #[test]
    fn release_only_drops_the_named_encounter() {
        let cache = BurstReviewCache::default();
        seed(&cache, version(1, 5));
        cache.release(2);
        assert!(cache.slot().is_some());
        cache.release(1);
        assert!(cache.slot().is_none());
    }
}
