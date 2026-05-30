CREATE TABLE user_facts_multivalue (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('guest', 'user')),
  owner_id TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_label TEXT NOT NULL,
  fact_value TEXT NOT NULL,
  fact_value_norm TEXT NOT NULL,
  confidence REAL NOT NULL,
  source_conversation_id TEXT NOT NULL,
  source_text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (owner_kind, owner_id, fact_key, fact_value_norm)
) STRICT;

INSERT INTO user_facts_multivalue (
  id, owner_kind, owner_id, fact_key, fact_label, fact_value, fact_value_norm,
  confidence, source_conversation_id, source_text, created_at, updated_at
)
SELECT
  id,
  owner_kind,
  owner_id,
  fact_key,
  fact_label,
  fact_value,
  lower(
    trim(
      replace(
        replace(
          replace(
            replace(
              replace(
                replace(fact_value, '''', ''),
                '’',
                ''
              ),
              '-',
              ' '
            ),
            '.',
            ' '
          ),
          ',',
          ' '
        ),
        '  ',
        ' '
      )
    )
  ),
  confidence,
  source_conversation_id,
  source_text,
  created_at,
  updated_at
FROM user_facts;

DROP TABLE user_facts;

ALTER TABLE user_facts_multivalue RENAME TO user_facts;

CREATE INDEX user_facts_owner_updated_idx
  ON user_facts (owner_kind, owner_id, updated_at DESC);

CREATE INDEX user_facts_owner_key_updated_idx
  ON user_facts (owner_kind, owner_id, fact_key, updated_at DESC);
