-- scripts/lms-readonly-role.sql — run ONCE on the Launchpad (Action AI LMS)
-- database, by hand, in the Supabase SQL editor. Creates the read-only login
-- this dashboard uses (LMS_READONLY_DATABASE_URL). Changes no data.
--
-- Replace <PASSWORD> with a long random value first (openssl rand -base64 32).
-- Pooler login name: kpi_dashboard_ro.<project-ref>

CREATE ROLE kpi_dashboard_ro LOGIN PASSWORD '<PASSWORD>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
  BYPASSRLS;   -- LMS tables have RLS on with no policies: without this every count reads 0

ALTER ROLE kpi_dashboard_ro SET default_transaction_read_only = on;
ALTER ROLE kpi_dashboard_ro SET statement_timeout = '120s';

GRANT USAGE ON SCHEMA public TO kpi_dashboard_ro;

-- Only the tables the KPI queries read (Data Labs spec §2 + the Slack query).
GRANT SELECT ON
  profiles, program_members, program_courses, modules, steps,
  program_videos, program_quizzes, program_surveys, surveys, program_completion_criteria,
  video_progress, step_progress, survey_responses, quiz_attempts, practice_progress,
  certificate_issues, survey_questions, ops_run_snapshots
TO kpi_dashboard_ro;

-- Check (as kpi_dashboard_ro): both must be > 0.
--   SELECT count(*) FROM profiles;  SELECT count(*) FROM ops_run_snapshots;
--
-- If CREATE ROLE ... BYPASSRLS is refused, create the role without BYPASSRLS and
-- give it a read policy on each table above instead, e.g.:
--   CREATE POLICY kpi_dashboard_ro_read ON profiles FOR SELECT TO kpi_dashboard_ro USING (true);
--
-- Remove everything:
--   REVOKE ALL ON ALL TABLES IN SCHEMA public FROM kpi_dashboard_ro;
--   REVOKE USAGE ON SCHEMA public FROM kpi_dashboard_ro;
--   DROP ROLE kpi_dashboard_ro;
