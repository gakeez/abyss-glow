ALTER TABLE memory_preferences
  ADD COLUMN correction_mode TEXT NOT NULL DEFAULT 'normal'
  CHECK (correction_mode IN ('gentle', 'normal', 'direct'));

ALTER TABLE memory_preferences
  ADD COLUMN reply_length TEXT NOT NULL DEFAULT 'normal'
  CHECK (reply_length IN ('short', 'normal'));

CREATE TABLE fact_tombstones (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_label TEXT NOT NULL,
  fact_value_norm TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  UNIQUE (owner_kind, owner_id, fact_key, fact_value_norm)
) STRICT;

CREATE INDEX fact_tombstones_owner_key_idx
  ON fact_tombstones (owner_kind, owner_id, fact_key);
