ALTER TABLE conversation_postprocess_jobs
  ADD COLUMN stt_status TEXT NOT NULL DEFAULT 'skipped'
  CHECK (stt_status IN ('pending', 'running', 'ready', 'failed', 'skipped'));

ALTER TABLE conversation_postprocess_jobs
  ADD COLUMN feedback_report_status TEXT NOT NULL DEFAULT 'skipped'
  CHECK (feedback_report_status IN ('pending', 'running', 'ready', 'failed', 'skipped'));

CREATE TABLE post_session_stt_turns (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  source_client_message_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  language_code TEXT NOT NULL,
  phrase_set_version TEXT NOT NULL,
  audio_duration_ms INTEGER NOT NULL,
  live_text TEXT NOT NULL,
  stt_text TEXT,
  normalized_stt_text TEXT,
  status TEXT NOT NULL CHECK (status IN ('ready', 'failed', 'skipped')),
  error_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (conversation_id, source_client_message_id)
) STRICT;

CREATE INDEX post_session_stt_turns_conversation_idx
  ON post_session_stt_turns (conversation_id, sequence ASC);

CREATE TABLE conversation_feedback_reports (
  conversation_id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'failed', 'skipped')),
  model TEXT NOT NULL,
  report_json TEXT,
  error_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX conversation_feedback_reports_owner_updated_idx
  ON conversation_feedback_reports (owner_kind, owner_id, updated_at DESC);
