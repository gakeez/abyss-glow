CREATE TABLE conversation_postprocess_jobs (
  conversation_id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'ready', 'failed')),
  cleanup_status TEXT NOT NULL CHECK (cleanup_status IN ('pending', 'running', 'ready', 'failed', 'skipped')),
  summary_status TEXT NOT NULL CHECK (summary_status IN ('pending', 'running', 'ready', 'failed', 'skipped')),
  memory_status TEXT NOT NULL CHECK (memory_status IN ('pending', 'running', 'stored', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_expires_at INTEGER,
  last_error_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX conversation_postprocess_jobs_owner_status_idx
  ON conversation_postprocess_jobs (owner_kind, owner_id, status, updated_at DESC);

CREATE INDEX conversation_postprocess_jobs_status_lease_idx
  ON conversation_postprocess_jobs (status, lease_expires_at);

CREATE TABLE memory_sources (
  memory_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (memory_id, conversation_id),
  FOREIGN KEY (memory_id) REFERENCES user_memories(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX memory_sources_conversation_idx
  ON memory_sources (conversation_id);

CREATE INDEX memory_sources_owner_idx
  ON memory_sources (owner_kind, owner_id, created_at DESC);

INSERT OR IGNORE INTO memory_sources (
  memory_id, conversation_id, owner_kind, owner_id, created_at
)
SELECT id, conversation_id, owner_kind, owner_id, first_seen_at
FROM user_memories;
