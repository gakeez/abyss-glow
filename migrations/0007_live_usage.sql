CREATE TABLE conversation_live_usage (
  conversation_id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  model TEXT NOT NULL,
  voice_name TEXT NOT NULL,
  turn_coverage TEXT NOT NULL,
  usage_event_count INTEGER NOT NULL DEFAULT 0,
  first_usage_at INTEGER,
  last_usage_at INTEGER,
  prompt_token_count INTEGER,
  response_token_count INTEGER,
  total_token_count INTEGER,
  thoughts_token_count INTEGER,
  input_text_tokens INTEGER NOT NULL DEFAULT 0,
  input_audio_tokens INTEGER NOT NULL DEFAULT 0,
  output_text_tokens INTEGER NOT NULL DEFAULT 0,
  output_audio_tokens INTEGER NOT NULL DEFAULT 0,
  client_audio_chunk_count INTEGER NOT NULL DEFAULT 0,
  client_audio_bytes INTEGER NOT NULL DEFAULT 0,
  client_audio_duration_ms INTEGER NOT NULL DEFAULT 0,
  raw_last_usage_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX conversation_live_usage_owner_updated_idx
  ON conversation_live_usage (owner_kind, owner_id, updated_at DESC);
