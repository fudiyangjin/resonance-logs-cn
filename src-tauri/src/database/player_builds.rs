//! One immutable build per participating player in a finalized encounter.

use diesel::prelude::*;
use diesel::sql_types::{BigInt, Integer, Text};

use super::event_journal::EventJournalError;
use super::schema::encounter_player_builds as builds;
use crate::live::ipc::models::{CapturedPlayerBuild, PlayerBuildSnapshot};

#[derive(Debug, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPlayerBuild {
    pub encounter_id: i32,
    pub uid: i64,
    pub distribution: Option<String>,
    pub captured_at_ms: i64,
    pub snapshot: PlayerBuildSnapshot,
}

#[derive(Debug, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RecentPlayerBuild {
    #[serde(flatten)]
    pub build: HistoryPlayerBuild,
    pub display_index: i32,
}

#[derive(Insertable, Queryable, QueryableByName, Selectable, PartialEq)]
#[diesel(table_name = builds, treat_none_as_default_value = false)]
pub(super) struct StoredBuild {
    encounter_id: i32,
    player_uid: i64,
    distribution: Option<String>,
    captured_at_ms: i64,
    can_group: bool,
    snapshot: Vec<u8>,
}

impl StoredBuild {
    /// Run on the calling worker after releasing the database actor.
    pub(super) fn decode(self) -> Result<HistoryPlayerBuild, String> {
        let snapshot = rmp_serde::from_slice(&self.snapshot)
            .map_err(|error| format!("cannot decode player build: {error}"))?;
        Ok(HistoryPlayerBuild {
            encounter_id: self.encounter_id,
            uid: self.player_uid,
            distribution: self.distribution,
            captured_at_ms: self.captured_at_ms,
            snapshot,
        })
    }
}

#[derive(QueryableByName)]
pub(super) struct RankedBuild {
    #[diesel(embed)]
    stored: StoredBuild,
    #[diesel(sql_type = Integer)]
    display_index: i32,
}

impl RankedBuild {
    pub(super) fn decode(self) -> Result<RecentPlayerBuild, String> {
        Ok(RecentPlayerBuild {
            build: self.stored.decode()?,
            display_index: self.display_index,
        })
    }
}

/// Called within the same transaction as the encounter projection.
pub(super) fn publish(
    conn: &mut SqliteConnection,
    encounter_id: i32,
    captures: &[CapturedPlayerBuild],
    replay: bool,
) -> Result<(), EventJournalError> {
    let mut rows = Vec::with_capacity(captures.len());
    for build in captures {
        rows.push(StoredBuild {
            encounter_id,
            player_uid: build.uid,
            distribution: build.distribution.clone(),
            captured_at_ms: build.captured_at_ms,
            can_group: build.can_group,
            snapshot: rmp_serde::to_vec_named(&build.snapshot)
                .map_err(|error| EventJournalError::InvalidInput(error.to_string()))?,
        });
    }
    if replay {
        rows.sort_unstable_by_key(|row| row.player_uid);
        let stored = builds::table
            .filter(builds::encounter_id.eq(encounter_id))
            .order(builds::player_uid)
            .select(StoredBuild::as_select())
            .load(conn)?;
        if rows != stored {
            return Err(EventJournalError::FinalizeConflict(encounter_id));
        }
    } else if !rows.is_empty() {
        diesel::insert_into(builds::table)
            .values(&rows)
            .execute(conn)?;
    }
    Ok(())
}

pub(super) fn uids(
    conn: &mut SqliteConnection,
    encounter_id: i32,
) -> Result<Vec<i64>, EventJournalError> {
    Ok(builds::table
        .filter(builds::encounter_id.eq(encounter_id))
        .select(builds::player_uid)
        .load(conn)?)
}

pub(super) fn single(
    conn: &mut SqliteConnection,
    encounter_id: i32,
    uid: i64,
) -> QueryResult<Option<StoredBuild>> {
    builds::table
        .find((encounter_id, uid))
        .select(StoredBuild::as_select())
        .first(conn)
        .optional()
}

pub(super) fn recent(
    conn: &mut SqliteConnection,
    distribution: &str,
    uid: i64,
) -> QueryResult<Vec<RankedBuild>> {
    // Match the history list: rank all finished encounters before filtering
    // by player. Pruning can change these labels without changing their IDs.
    diesel::sql_query(
        "WITH ranked AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY started_at_ms, id) AS display_index
            FROM encounters WHERE ended_at_ms IS NOT NULL
        )
        SELECT b.*, ranked.display_index
        FROM encounter_player_builds AS b
        JOIN ranked ON ranked.id = b.encounter_id
        WHERE b.distribution = ? AND b.player_uid = ? AND b.can_group
        ORDER BY b.captured_at_ms DESC, b.encounter_id DESC",
    )
    .bind::<Text, _>(distribution)
    .bind::<BigInt, _>(uid)
    .load(conn)
}
