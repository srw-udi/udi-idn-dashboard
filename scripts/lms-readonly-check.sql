-- scripts/lms-readonly-check.sql — why can kpi_dashboard_ro not read a table?
-- Run in the Supabase SQL editor of the PROD project (vcgmtgbailevinmdeqpg).
-- Read-only. Send the result rows to whoever maintains the dashboard.

SELECT
  t.name                                                    AS table_name,
  n.nspname                                                 AS schema,
  c.relowner::regrole                                       AS owner,
  c.relrowsecurity                                          AS rls_on,
  CASE WHEN c.oid IS NULL THEN NULL
       ELSE has_table_privilege('kpi_dashboard_ro', c.oid, 'SELECT') END AS ro_can_select,
  current_user                                              AS you_are
FROM unnest(ARRAY[
  'profiles', 'program_members', 'program_courses', 'modules', 'steps',
  'program_videos', 'program_quizzes', 'program_surveys', 'surveys', 'program_completion_criteria',
  'video_progress', 'step_progress', 'survey_responses', 'quiz_attempts', 'practice_progress',
  'certificate_issues', 'survey_questions', 'ops_run_snapshots'
]) AS t(name)
LEFT JOIN pg_class c ON c.relname = t.name AND c.relkind IN ('r', 'p', 'v')
LEFT JOIN pg_namespace n ON n.oid = c.relnamespace
ORDER BY ro_can_select NULLS FIRST, t.name;

-- The role itself: can it log in and does it bypass RLS?
SELECT rolname, rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname = 'kpi_dashboard_ro';
