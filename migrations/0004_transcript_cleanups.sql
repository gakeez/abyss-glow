CREATE TABLE transcript_cleanups (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL UNIQUE,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'failed', 'skipped')),
  error_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX transcript_cleanups_conversation_status_idx
  ON transcript_cleanups (conversation_id, status);

CREATE TABLE cleaned_transcript_chunks (
  id TEXT PRIMARY KEY,
  cleanup_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  source_transcript_chunk_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  speaker TEXT NOT NULL CHECK (speaker IN ('user', 'agent')),
  raw_text TEXT NOT NULL,
  cleaned_text TEXT NOT NULL,
  changed INTEGER NOT NULL CHECK (changed IN (0, 1)),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (cleanup_id) REFERENCES transcript_cleanups(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (source_transcript_chunk_id) REFERENCES transcript_chunks(id) ON DELETE CASCADE,
  UNIQUE (cleanup_id, source_transcript_chunk_id)
) STRICT;

CREATE INDEX cleaned_transcript_chunks_cleanup_sequence_idx
  ON cleaned_transcript_chunks (cleanup_id, sequence ASC);

CREATE INDEX cleaned_transcript_chunks_conversation_sequence_idx
  ON cleaned_transcript_chunks (conversation_id, sequence ASC);
