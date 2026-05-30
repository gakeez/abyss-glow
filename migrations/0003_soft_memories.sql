CREATE TABLE user_memories (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('profile', 'interest', 'episode', 'learning')),
  slot_key TEXT NOT NULL,
  summary TEXT NOT NULL,
  value_text TEXT,
  evidence_quote TEXT NOT NULL,
  confidence REAL NOT NULL,
  sensitivity TEXT NOT NULL CHECK (sensitivity IN ('none', 'low', 'high')),
  source_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER,
  status TEXT NOT NULL CHECK (status IN ('active', 'superseded', 'archived', 'deleted', 'blocked')) DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  UNIQUE (owner_kind, owner_id, memory_type, slot_key)
) STRICT;

CREATE INDEX user_memories_owner_active_idx
  ON user_memories (owner_kind, owner_id, status, last_seen_at DESC);

CREATE INDEX user_memories_conversation_idx
  ON user_memories (conversation_id);

CREATE TABLE interest_profile (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  interest_key TEXT NOT NULL,
  label TEXT NOT NULL,
  category TEXT,
  weight REAL NOT NULL DEFAULT 0.5,
  confidence REAL NOT NULL,
  recurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  source_memory_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'archived', 'deleted', 'blocked')) DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (source_memory_id) REFERENCES user_memories(id) ON DELETE SET NULL,
  UNIQUE (owner_kind, owner_id, interest_key)
) STRICT;

CREATE INDEX interest_profile_owner_weight_idx
  ON interest_profile (owner_kind, owner_id, status, weight DESC, last_seen_at DESC);

CREATE TABLE memory_audit_log (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  memory_id TEXT,
  conversation_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('insert', 'update', 'skip', 'reject', 'claim')),
  reason TEXT,
  candidate_json TEXT,
  before_json TEXT,
  after_json TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'user', 'admin', 'job')),
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX memory_audit_log_owner_created_idx
  ON memory_audit_log (owner_kind, owner_id, created_at DESC);

CREATE TABLE memory_tombstones (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('profile', 'interest', 'episode', 'learning')),
  slot_key TEXT NOT NULL,
  value_hash TEXT,
  reason TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  UNIQUE (owner_kind, owner_id, memory_type, slot_key)
) STRICT;

CREATE INDEX memory_tombstones_owner_slot_idx
  ON memory_tombstones (owner_kind, owner_id, memory_type, slot_key);
