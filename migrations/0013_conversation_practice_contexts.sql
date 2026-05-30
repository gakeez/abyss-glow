CREATE TABLE conversation_practice_contexts (
  conversation_id TEXT PRIMARY KEY,
  practice_mode TEXT NOT NULL CHECK (practice_mode IN ('seo_networking')),
  business_focus TEXT NOT NULL CHECK (
    business_focus IN (
      'technical_seo',
      'content_seo',
      'seo_consultant',
      'agency_owner',
      'in_house_seo',
      'affiliate_seo'
    )
  ),
  networking_goal TEXT NOT NULL CHECK (
    networking_goal IN (
      'meet_peers',
      'find_collaborators',
      'find_clients',
      'learn_trends',
      'talk_to_speakers'
    )
  ),
  speaking_state TEXT NOT NULL CHECK (
    speaking_state IN (
      'understand_more_than_speak',
      'simple_chat_but_stuck',
      'can_talk_need_fluency',
      'nervous_to_start'
    )
  ),
  current_step TEXT NOT NULL CHECK (
    current_step IN ('intro', 'follow_up', 'open_networking')
  ),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX conversation_practice_contexts_mode_step_idx
  ON conversation_practice_contexts (practice_mode, current_step, updated_at DESC);
