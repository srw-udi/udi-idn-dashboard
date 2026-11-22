-- scripts/lms-readonly-grants.sql — give kpi_dashboard_ro read access to the
-- tables the KPI queries use. Run in the Supabase SQL editor of the PROD
-- project (vcgmtgbailevinmdeqpg) after lms-readonly-role.sql. Safe to re-run;
-- changes no data.
--
-- One GRANT per table: a table missing in this database ("MISSING: …") or one
-- that cannot be granted ("FAILED: … (reason)") is reported as a NOTICE and
-- does not undo the others. Then run lms-readonly-check.sql.

GRANT USAGE ON SCHEMA public TO kpi_dashboard_ro;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'program_members', 'program_courses', 'modules', 'steps',
    'program_videos', 'program_quizzes', 'program_surveys', 'surveys', 'program_completion_criteria',
    'video_progress', 'step_progress', 'survey_responses', 'quiz_attempts', 'practice_progress',
    'certificate_issues', 'survey_questions', 'ops_run_snapshots'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'MISSING: %', t;
    ELSE
      BEGIN
        EXECUTE format('GRANT SELECT ON public.%I TO kpi_dashboard_ro', t);
      EXCEPTION WHEN OTHERS THEN
        -- keep going: one table we cannot grant must not undo the others
        RAISE NOTICE 'FAILED: % (%)', t, SQLERRM;
      END;
    END IF;
  END LOOP;
END $$;

-- Check: 18 rows expected.
SELECT table_name
FROM information_schema.role_table_grants
WHERE grantee = 'kpi_dashboard_ro' AND privilege_type = 'SELECT'
ORDER BY 1;

-- If the dashboard then reads 0 sign-ups (RLS hides every row), run:
--   ALTER ROLE kpi_dashboard_ro BYPASSRLS;
