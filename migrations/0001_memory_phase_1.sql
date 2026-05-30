CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  style TEXT NOT NULL CHECK (style IN ('chill', 'witty', 'warm')),
  language_pair TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'ended')),
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE INDEX conversations_owner_updated_idx
  ON conversations (owner_kind, owner_id, updated_at DESC);

CREATE TABLE transcript_chunks (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  client_message_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  speaker TEXT NOT NULL CHECK (speaker IN ('user', 'agent')),
  text TEXT NOT NULL,
  finalized_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (conversation_id, client_message_id)
) STRICT;

CREATE INDEX transcript_chunks_conversation_sequence_idx
  ON transcript_chunks (conversation_id, sequence ASC);

CREATE TABLE session_summaries (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL UNIQUE,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  summary_text TEXT,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'failed', 'skipped')),
  error_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX session_summaries_owner_ready_idx
  ON session_summaries (owner_kind, owner_id, status, created_at DESC);
