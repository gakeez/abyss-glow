CREATE TABLE conversation_practice_targets (
  conversation_id TEXT PRIMARY KEY,
  target_source TEXT NOT NULL CHECK (target_source = 'saved_expression'),
  target_expression TEXT NOT NULL,
  usage_zh TEXT NOT NULL,
  source_saved_expression_id TEXT,
  source_scenario_label TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;
