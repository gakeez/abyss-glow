CREATE TABLE memory_preferences (
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  memory_enabled INTEGER NOT NULL CHECK (memory_enabled IN (0, 1)) DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_kind, owner_id)
) STRICT;

CREATE INDEX memory_preferences_updated_idx
  ON memory_preferences (updated_at DESC);
