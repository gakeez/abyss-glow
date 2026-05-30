ALTER TABLE conversation_postprocess_jobs
  ADD COLUMN adaptation_status TEXT NOT NULL DEFAULT 'skipped'
  CHECK (adaptation_status IN ('pending', 'running', 'stored', 'failed', 'skipped'));

CREATE TABLE error_patterns (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  pattern_key TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('grammar', 'lexical', 'fluency', 'pragmatic')),
  description TEXT NOT NULL,
  bad_example TEXT,
  good_example TEXT,
  explanation TEXT,
  evidence_quote TEXT NOT NULL,
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  severity REAL NOT NULL DEFAULT 0.5,
  confidence REAL NOT NULL,
  source_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidate', 'active', 'archived', 'deleted', 'blocked')) DEFAULT 'candidate',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (owner_kind, owner_id, pattern_key)
) STRICT;

CREATE INDEX error_patterns_owner_status_idx
  ON error_patterns (owner_kind, owner_id, status, last_seen_at DESC);

CREATE INDEX error_patterns_conversation_idx
  ON error_patterns (conversation_id);

CREATE TABLE style_adaptation_signals (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  signal_key TEXT NOT NULL,
  signal_type TEXT NOT NULL CHECK (
    signal_type IN (
      'correction_density',
      'correction_preference',
      'initiative_level',
      'humor_tolerance',
      'warmth_level',
      'response_length'
    )
  ),
  summary TEXT NOT NULL,
  value_text TEXT,
  value_num REAL,
  evidence_quote TEXT NOT NULL,
  evidence_mode TEXT NOT NULL CHECK (evidence_mode IN ('explicit_user', 'behavioral')),
  confidence REAL NOT NULL,
  source_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidate', 'active', 'archived', 'deleted', 'blocked')) DEFAULT 'candidate',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (owner_kind, owner_id, signal_key)
) STRICT;

CREATE INDEX style_adaptation_signals_owner_status_idx
  ON style_adaptation_signals (owner_kind, owner_id, status, last_seen_at DESC);

CREATE INDEX style_adaptation_signals_conversation_idx
  ON style_adaptation_signals (conversation_id);

CREATE TABLE adaptation_sources (
  adaptation_kind TEXT NOT NULL CHECK (adaptation_kind IN ('error_pattern', 'style_signal')),
  adaptation_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (adaptation_kind, adaptation_id, conversation_id),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX adaptation_sources_conversation_idx
  ON adaptation_sources (conversation_id);

CREATE INDEX adaptation_sources_owner_idx
  ON adaptation_sources (owner_kind, owner_id, created_at DESC);

CREATE TABLE adaptation_audit_log (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  adaptation_kind TEXT CHECK (adaptation_kind IN ('error_pattern', 'style_signal')),
  adaptation_id TEXT,
  conversation_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('insert', 'update', 'skip', 'reject', 'claim')),
  reason TEXT,
  candidate_json TEXT,
  before_json TEXT,
  after_json TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'user', 'admin', 'job')),
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX adaptation_audit_log_owner_created_idx
  ON adaptation_audit_log (owner_kind, owner_id, created_at DESC);
