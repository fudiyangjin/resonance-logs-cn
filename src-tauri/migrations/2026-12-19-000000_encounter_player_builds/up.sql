CREATE TABLE encounter_player_builds (
  encounter_id INTEGER NOT NULL REFERENCES encounters(id) ON DELETE CASCADE,
  player_uid INTEGER NOT NULL,
  distribution TEXT,
  captured_at_ms INTEGER NOT NULL,
  can_group INTEGER NOT NULL,
  snapshot BLOB NOT NULL,
  PRIMARY KEY (encounter_id, player_uid)
) WITHOUT ROWID;

CREATE INDEX idx_encounter_player_builds_recent
  ON encounter_player_builds(distribution, player_uid, captured_at_ms DESC, encounter_id DESC)
  WHERE can_group;
