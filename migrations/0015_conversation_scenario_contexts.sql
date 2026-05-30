CREATE TABLE conversation_scenario_contexts (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  practice_mode TEXT NOT NULL CHECK (
    practice_mode IN ('scenario_preset', 'custom_scene_pending')
  ),
  scenario_id TEXT CHECK (
    scenario_id IS NULL OR scenario_id IN (
      'industry_event',
      'work_meeting',
      'job_interview',
      'travel_service',
      'client_conversation'
    )
  ),
  profile_chips_json TEXT NOT NULL DEFAULT '[]',
  selected_profile_chip TEXT CHECK (
    selected_profile_chip IS NULL OR selected_profile_chip IN (
      'work',
      'travel',
      'interview',
      'social'
    )
  ),
  selection_source TEXT CHECK (
    selection_source IS NULL OR selection_source IN ('preset', 'auto')
  ),
  current_step TEXT NOT NULL CHECK (
    current_step IN ('open', 'follow_up', 'advance_or_close')
  ),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX conversation_scenario_contexts_mode_scenario_idx
  ON conversation_scenario_contexts (
    practice_mode,
    scenario_id,
    current_step,
    updated_at DESC
  );
