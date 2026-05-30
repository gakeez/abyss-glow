ALTER TABLE conversation_scenario_contexts
  ADD COLUMN resolved_scene_source TEXT;

ALTER TABLE conversation_scenario_contexts
  ADD COLUMN resolved_scene_label_zh TEXT;

ALTER TABLE conversation_scenario_contexts
  ADD COLUMN resolved_scene_summary_zh TEXT;

ALTER TABLE conversation_scenario_contexts
  ADD COLUMN resolved_partner_role TEXT;

ALTER TABLE conversation_scenario_contexts
  ADD COLUMN resolved_user_goal_zh TEXT;
