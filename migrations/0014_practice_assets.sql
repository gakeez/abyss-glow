CREATE TABLE practice_assets (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('self_intro_draft')),
  practice_mode TEXT NOT NULL CHECK (practice_mode IN ('seo_networking')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source_conversation_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('accepted', 'archived')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (source_conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
) STRICT;

CREATE INDEX practice_assets_owner_mode_type_status_idx
  ON practice_assets (
    owner_kind,
    owner_id,
    practice_mode,
    asset_type,
    status,
    updated_at DESC
  );

CREATE INDEX practice_assets_source_conversation_idx
  ON practice_assets (source_conversation_id);
