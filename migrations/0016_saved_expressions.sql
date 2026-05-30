CREATE TABLE saved_expressions (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind = 'user'),
  owner_id TEXT NOT NULL,
  phrase TEXT NOT NULL,
  phrase_norm TEXT NOT NULL,
  usage_zh TEXT NOT NULL,
  source_conversation_id TEXT NOT NULL,
  source_expression_index INTEGER NOT NULL,
  source_practice_mode TEXT,
  source_scenario_id TEXT,
  source_scenario_label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (source_conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (owner_kind, owner_id, phrase_norm)
) STRICT;

CREATE INDEX saved_expressions_owner_updated_idx
  ON saved_expressions (owner_kind, owner_id, updated_at DESC);

CREATE INDEX saved_expressions_owner_source_idx
  ON saved_expressions (owner_kind, owner_id, source_conversation_id);
