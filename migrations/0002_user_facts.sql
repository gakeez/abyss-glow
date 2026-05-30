CREATE TABLE user_facts (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_label TEXT NOT NULL,
  fact_value TEXT NOT NULL,
  confidence REAL NOT NULL,
  source_conversation_id TEXT NOT NULL,
  source_text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (owner_kind, owner_id, fact_key)
) STRICT;

CREATE INDEX user_facts_owner_updated_idx
  ON user_facts (owner_kind, owner_id, updated_at DESC);
