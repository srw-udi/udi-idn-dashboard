// lib/lms/sql.ts — the read-only queries this dashboard runs on the Launchpad
// (Action AI LMS) database. $1 is the reference time T as a UTC literal
// ("YYYY-MM-DD HH:MI:SS"); timestamps there are UTC in `timestamp` columns and
// are never converted.

/** Slack runs, newest first. T = taken_at rounded UP to the whole second (spec §3). */
const SNAPSHOTS = `
SELECT to_char(taken_at, 'YYYY-MM-DD HH24:MI:SS.US') AS taken_at,
       to_char(date_trunc('second', taken_at)
               + CASE WHEN taken_at > date_trunc('second', taken_at) THEN interval '1 second' ELSE interval '0' END,
               'YYYY-MM-DD HH24:MI:SS') AS t,
       track1_participants, track1_graduates, track1_certificates,
       lp_participants, lp_graduates, lp_certificates,
       total_participants, total_graduates
FROM ops_run_snapshots ORDER BY taken_at DESC`;

export const LATEST_SNAPSHOT = `${SNAPSHOTS} LIMIT 1`;
/** Enough rows to find the two latest 10:00/17:00 KST posts past a manual rerun or two. */
export const RECENT_SNAPSHOTS = `${SNAPSHOTS} LIMIT 6`;

/**
 * The Slack post's Launchpad count, copied from actionailms lib/ops-launchpad.ts
 * (Data Labs Slack alert KPI definition v3, §4-1), without the stream options.
 * Used only to check that a recount at taken_at lands on the stored snapshot.
 * When the LMS query changes, copy it again.
 */
export const SLACK_LAUNCHPAD_COUNTS = String.raw`
WITH params AS (SELECT $1::timestamp AS t),
 stu_all AS (
  SELECT p.id, p.is_active, lower(trim(p.email)) AS em,
         (p.email ~* '@(udimpact|udlabs|ud-impact|underdogs)') AS internal,
         (lower(p.email) ~ '(^|[^a-z])test' OR lower(coalesce(p.name, '')) ~ '(^|[^a-z])test') AS testish,
         CASE WHEN length(regexp_replace(coalesce(p.student_id, ''), '\D', '', 'g')) >= 6 AND p.university_id IS NOT NULL
              THEN p.university_id || '|' || regexp_replace(p.student_id, '\D', '', 'g') || '|' || lower(trim(coalesce(p.name, ''))) END AS pkey
  FROM profiles p, params WHERE p.role = 'student' AND p.created_at <= params.t),
 stu  AS (SELECT * FROM stu_all WHERE NOT internal),
 mem  AS (SELECT DISTINCT pm.profile_id, pm.program_id FROM program_members pm JOIN stu ON stu.id = pm.profile_id, params WHERE pm.created_at <= params.t),
 part AS (SELECT s.* FROM stu s WHERE s.is_active AND EXISTS (SELECT 1 FROM mem m WHERE m.profile_id = s.id)),
 items AS (
  SELECT program_id, 'v' AS t, video_id AS id FROM program_videos UNION SELECT program_id, 'q', quiz_id FROM program_quizzes UNION SELECT program_id, 's', survey_id FROM program_surveys
  UNION SELECT pc.program_id, CASE WHEN st.video_id IS NOT NULL THEN 'v' WHEN st.quiz_id IS NOT NULL THEN 'q' ELSE 's' END, coalesce(st.video_id, st.quiz_id, st.survey_id)
  FROM program_courses pc JOIN modules mo ON mo.course_id = pc.course_id JOIN steps st ON st.module_id = mo.id
  WHERE pc.program_id <> 8 AND coalesce(st.video_id, st.quiz_id, st.survey_id) IS NOT NULL),
 req  AS (SELECT * FROM items WHERE t <> 's' OR id IN (SELECT id FROM surveys WHERE is_completion_required)),
 need AS (SELECT program_id, count(*) FILTER (WHERE t = 'v') nv, count(*) FILTER (WHERE t = 'q') nq, count(*) FILTER (WHERE t = 's') ns FROM req GROUP BY 1),
 vth  AS (SELECT program_id, overall_threshold_percent AS o FROM program_completion_criteria WHERE kind = 'vod'),
 got  AS (SELECT m.program_id, m.profile_id,
   count(DISTINCT r.id) FILTER (WHERE r.t = 'v' AND EXISTS (SELECT 1 FROM video_progress vp, params WHERE vp.profile_id = m.profile_id AND vp.video_id = r.id
        AND (vp.is_completed OR vp.max_progress_ratio >= 80) AND coalesce(vp.completed_at, vp.updated_at) <= params.t)) AS hv,
   count(DISTINCT r.id) FILTER (WHERE r.t = 'q' AND EXISTS (SELECT 1 FROM quiz_attempts qa, params WHERE qa.profile_id = m.profile_id AND qa.quiz_id = r.id AND qa.is_passed AND qa.created_at <= params.t)) AS hq,
   count(DISTINCT r.id) FILTER (WHERE r.t = 's' AND EXISTS (SELECT 1 FROM survey_responses sr, params WHERE sr.profile_id = m.profile_id AND sr.survey_id = r.id AND sr.submitted_at <= params.t)) AS hs
  FROM (SELECT DISTINCT m.program_id, m.profile_id FROM mem m JOIN part ON part.id = m.profile_id) m JOIN req r ON r.program_id = m.program_id GROUP BY 1, 2),
 grad AS (SELECT DISTINCT g.profile_id, g.program_id FROM got g JOIN need n USING (program_id) JOIN vth USING (program_id)
          WHERE g.hv * 100 >= vth.o * n.nv AND g.hq >= n.nq AND g.hs >= n.ns),
 gacc AS (SELECT DISTINCT s.* FROM stu s JOIN grad g ON g.profile_id = s.id),
 cert AS (SELECT DISTINCT c.profile_id FROM certificate_issues c, params WHERE c.status = 'issued' AND c.issued_at <= params.t),
 cacc AS (SELECT s.* FROM stu s JOIN cert c ON c.profile_id = s.id)
SELECT
  (SELECT count(DISTINCT coalesce(pkey, 'id' || id)) FROM part WHERE NOT testish) AS participants,
  (SELECT count(DISTINCT coalesce(pkey, 'id' || id)) FROM gacc WHERE NOT testish) AS graduates,
  (SELECT count(DISTINCT coalesce(pkey, 'id' || id)) FROM cacc WHERE NOT testish) AS certificates`;

/**
 * Data Labs KPI Calculation Spec §4, unchanged except the reference time is $1.
 * Returns one row: Launchpad person-level chain (Steps 1–8, no link check).
 */
// Pre/post pairs keep only starters (rep.nsteps > 0). The filter sits in `rat`,
// which already joins `rep`: joining `rep` again in `pers` made the planner loop
// over the CTE once per survey answer (~39 s instead of ~1.7 s; same counts).
export const QUALITY_CHAIN = String.raw`-- Launchpad person-level chain (reference implementation). Read-only. Returns one row of counts.
WITH params AS (SELECT $1::timestamp AS t),
ck AS (SELECT pc.program_id, s.kind || ':' || coalesce(s.video_id::text, s.quiz_id::text, s.survey_id::text, s.practice_id::text) AS k
       FROM program_courses pc JOIN modules m ON m.course_id = pc.course_id JOIN steps s ON s.module_id = m.id
       WHERE coalesce(s.video_id::text, s.quiz_id::text, s.survey_id::text, s.practice_id::text) IS NOT NULL),
base AS (SELECT DISTINCT k FROM ck WHERE program_id = 8),
t1 AS (SELECT program_id FROM ck GROUP BY program_id
       HAVING count(DISTINCT k) FILTER (WHERE k IN (SELECT k FROM base)) >= 0.9 * (SELECT count(*) FROM base)),
acct AS (SELECT DISTINCT ON (p.id) p.id AS pid, pm.created_at AS joined_at,
           md5(CASE WHEN length(regexp_replace(coalesce(p.student_id, ''), '\D', '', 'g')) >= 6 AND p.university_id IS NOT NULL
                    THEN p.university_id || '|' || regexp_replace(p.student_id, '\D', '', 'g') || '|' || lower(trim(coalesce(p.name, '')))
                    ELSE 'id' || p.id END) AS person
         FROM profiles p JOIN program_members pm ON pm.profile_id = p.id AND pm.program_id IN (SELECT program_id FROM t1) AND pm.created_at <= (SELECT t FROM params)
         WHERE p.role = 'student' AND p.is_active AND p.email !~* '@(udimpact|udlabs|ud-impact|underdogs)'
           AND NOT (lower(p.email) ~ '(^|[^a-z])test' OR lower(coalesce(p.name, '')) ~ '(^|[^a-z])test')
         ORDER BY p.id, pm.created_at),
st8 AS (SELECT s.id AS step_id, m.sort_order AS mo, s.video_id, s.survey_id, s.quiz_id, s.practice_id
        FROM program_courses pc JOIN modules m ON m.course_id = pc.course_id JOIN steps s ON s.module_id = m.id WHERE pc.program_id = 8),
sa AS (SELECT pc.program_id, s.id AS step_id, m.sort_order AS mo, s.kind,
              row_number() OVER (PARTITION BY pc.program_id, m.sort_order, s.kind ORDER BY s.sort_order, s.id) AS r
       FROM program_courses pc JOIN modules m ON m.course_id = pc.course_id JOIN steps s ON s.module_id = m.id WHERE pc.program_id IN (SELECT program_id FROM t1)),
smap AS (SELECT a.step_id, b.step_id AS step8 FROM sa a JOIN sa b ON b.program_id = 8 AND b.mo = a.mo AND b.kind = a.kind AND b.r = a.r),
ev AS (
  SELECT v.profile_id AS pid, st8.step_id FROM video_progress v JOIN acct ON acct.pid = v.profile_id JOIN st8 ON st8.video_id = v.video_id
   WHERE v.created_at <= (SELECT t FROM params) AND (v.is_completed OR v.max_progress_ratio >= 100) AND (v.completed_at IS NULL OR v.completed_at <= (SELECT t FROM params))
  UNION SELECT r.profile_id, st8.step_id FROM survey_responses r JOIN acct ON acct.pid = r.profile_id JOIN st8 ON st8.survey_id = r.survey_id WHERE r.submitted_at <= (SELECT t FROM params)
  UNION SELECT a.profile_id, st8.step_id FROM quiz_attempts a JOIN acct ON acct.pid = a.profile_id JOIN st8 ON st8.quiz_id = a.quiz_id WHERE a.submitted_at <= (SELECT t FROM params)
  UNION SELECT pp.profile_id, st8.step_id FROM practice_progress pp JOIN acct ON acct.pid = pp.profile_id JOIN st8 ON st8.practice_id = pp.practice_id WHERE pp.completed_at <= (SELECT t FROM params)
  UNION SELECT sp.profile_id, smap.step8 FROM step_progress sp JOIN acct ON acct.pid = sp.profile_id JOIN smap ON smap.step_id = sp.step_id
   WHERE sp.is_completed AND coalesce(sp.completed_at, sp.updated_at) <= (SELECT t FROM params)),
per AS (SELECT e.pid, count(DISTINCT e.step_id) AS nsteps, max(st8.mo) AS mo_max FROM ev e JOIN st8 ON st8.step_id = e.step_id GROUP BY 1),
items AS (SELECT program_id, 'v' AS k, video_id AS id FROM program_videos WHERE program_id IN (SELECT program_id FROM t1)
   UNION SELECT program_id, 'q', quiz_id FROM program_quizzes WHERE program_id IN (SELECT program_id FROM t1)
   UNION SELECT program_id, 's', survey_id FROM program_surveys WHERE program_id IN (SELECT program_id FROM t1)
   UNION SELECT pc.program_id, CASE WHEN st.video_id IS NOT NULL THEN 'v' WHEN st.quiz_id IS NOT NULL THEN 'q' ELSE 's' END, coalesce(st.video_id, st.quiz_id, st.survey_id)
   FROM program_courses pc JOIN modules mo ON mo.course_id = pc.course_id JOIN steps st ON st.module_id = mo.id
   WHERE pc.program_id IN (SELECT program_id FROM t1)
     AND pc.program_id NOT IN (SELECT program_id FROM program_videos UNION SELECT program_id FROM program_quizzes UNION SELECT program_id FROM program_surveys)
     AND coalesce(st.video_id, st.quiz_id, st.survey_id) IS NOT NULL),
req AS (SELECT * FROM items WHERE k <> 's' OR id IN (SELECT id FROM surveys WHERE is_completion_required)),
need AS (SELECT r.program_id, count(*) FILTER (WHERE r.k = 'v') nv, count(*) FILTER (WHERE r.k = 'q') nq, count(*) FILTER (WHERE r.k = 's') ns, max(c.overall_threshold_percent) o
         FROM req r LEFT JOIN program_completion_criteria c ON c.program_id = r.program_id AND c.kind = 'vod' GROUP BY 1),
mem AS (SELECT DISTINCT pm.profile_id AS pid, pm.program_id FROM program_members pm JOIN acct ON acct.pid = pm.profile_id WHERE pm.program_id IN (SELECT program_id FROM t1) AND pm.created_at <= (SELECT t FROM params)),
hit AS (SELECT vp.profile_id AS pid, 'v' AS k, vp.video_id AS id FROM video_progress vp JOIN acct ON acct.pid = vp.profile_id WHERE (vp.is_completed OR vp.max_progress_ratio >= 80) AND coalesce(vp.completed_at, vp.updated_at) <= (SELECT t FROM params)
   UNION SELECT qa.profile_id, 'q', qa.quiz_id FROM quiz_attempts qa JOIN acct ON acct.pid = qa.profile_id WHERE qa.is_passed AND qa.created_at <= (SELECT t FROM params)
   UNION SELECT sr.profile_id, 's', sr.survey_id FROM survey_responses sr JOIN acct ON acct.pid = sr.profile_id WHERE sr.submitted_at IS NOT NULL AND sr.submitted_at <= (SELECT t FROM params)),
got AS (SELECT m.pid, m.program_id, count(*) FILTER (WHERE h.k = 'v') hv, count(*) FILTER (WHERE h.k = 'q') hq, count(*) FILTER (WHERE h.k = 's') hs
        FROM mem m JOIN req r ON r.program_id = m.program_id JOIN hit h ON h.pid = m.pid AND h.k = r.k AND h.id = r.id GROUP BY 1, 2),
edu AS (SELECT DISTINCT g.pid FROM got g JOIN need n USING (program_id) WHERE g.hv * 100 >= n.o * n.nv AND g.hq >= n.nq AND g.hs >= n.ns),
cert AS (SELECT DISTINCT c.profile_id AS pid FROM certificate_issues c JOIN acct ON acct.pid = c.profile_id
         WHERE c.program_id IN (SELECT program_id FROM t1) AND c.created_at <= (SELECT t FROM params) AND c.status = 'issued'),
cert_p AS (SELECT DISTINCT a.person FROM acct a JOIN cert c USING (pid)),
ranked AS (SELECT a.*, (e.pid IS NOT NULL) AS is_edu, coalesce(p.nsteps, 0) AS nsteps, p.mo_max,
                  row_number() OVER (PARTITION BY a.person ORDER BY (e.pid IS NOT NULL) DESC, coalesce(p.nsteps, 0) DESC, a.joined_at, a.pid) AS rn
           FROM acct a LEFT JOIN edu e USING (pid) LEFT JOIN per p USING (pid)),
rep AS (SELECT * FROM ranked WHERE rn = 1),
rat AS (SELECT r.profile_id AS pid, r.survey_id, q.sort_order AS so, (r.answers_json::jsonb -> q.id::text ->> 0) AS v
        FROM survey_responses r JOIN rep ON rep.pid = r.profile_id AND rep.nsteps > 0 JOIN survey_questions q ON q.survey_id = r.survey_id AND q.kind = 'rating'
        WHERE r.survey_id IN (1, 10) AND r.submitted_at <= (SELECT t FROM params) AND q.sort_order IN (0,1,2,3,4,5,6,7,8,9,10,11,13,14,15)),
pp AS (SELECT pid, so, min(v::numeric) FILTER (WHERE survey_id = 1) AS pre, min(v::numeric) FILTER (WHERE survey_id = 10) AS post FROM rat WHERE v ~ '^[0-9]{1,2}$' GROUP BY 1, 2),
pers AS (SELECT p.pid, avg(pre) AS pre, avg(post) AS post FROM pp p WHERE pre IS NOT NULL AND post IS NOT NULL GROUP BY 1 HAVING count(DISTINCT so) = 15)
SELECT (SELECT string_agg(program_id::text, ',' ORDER BY program_id) FROM t1) AS t1_programs,
  (SELECT count(*) FROM acct) AS accounts,
  count(*) AS people,
  count(*) FILTER (WHERE r.nsteps > 0) AS started,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 1) AS reached_s2,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.is_edu) AS course_completers,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.is_edu AND r.person IN (SELECT person FROM cert_p)) AS certified_completers,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 2) AS reach_s3,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 3) AS reach_s4,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 4) AS reach_s5,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 5) AS reach_s6,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 6) AS reach_s7,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 7) AS reach_s8,
  (SELECT count(*) FROM pers) AS paired,
  (SELECT round(sum(pre), 4) FROM pers) AS sum_pre,
  (SELECT round(sum(post), 4) FROM pers) AS sum_post
FROM rep r;`;

// The Trend charts: Launchpad people by Jakarta day they signed up (joined_at),
// started (first completion record, same records and filters as `ev`) and
// completed (first issued Track 1 certificate of a completer). Same people as
// QUALITY_CHAIN: its CTEs unchanged, two more added, then a new final SELECT.
// Each kind adds up to sign-ups, starters and completers (checked before use).
const CHAIN_SELECT = "\nSELECT (SELECT string_agg";
if (!QUALITY_CHAIN.includes(CHAIN_SELECT)) throw new Error("QUALITY_CHAIN changed: update TREND_DAILY");
export const TREND_DAILY = QUALITY_CHAIN.slice(0, QUALITY_CHAIN.indexOf(CHAIN_SELECT)) + `,
fev AS (SELECT pid, min(ts) AS first_at FROM (
    SELECT v.profile_id AS pid, coalesce(v.completed_at, v.created_at) AS ts FROM video_progress v JOIN acct ON acct.pid = v.profile_id JOIN st8 ON st8.video_id = v.video_id
     WHERE v.created_at <= (SELECT t FROM params) AND (v.is_completed OR v.max_progress_ratio >= 100) AND (v.completed_at IS NULL OR v.completed_at <= (SELECT t FROM params))
    UNION ALL SELECT r.profile_id, r.submitted_at FROM survey_responses r JOIN acct ON acct.pid = r.profile_id JOIN st8 ON st8.survey_id = r.survey_id WHERE r.submitted_at <= (SELECT t FROM params)
    UNION ALL SELECT a.profile_id, a.submitted_at FROM quiz_attempts a JOIN acct ON acct.pid = a.profile_id JOIN st8 ON st8.quiz_id = a.quiz_id WHERE a.submitted_at <= (SELECT t FROM params)
    UNION ALL SELECT pp.profile_id, pp.completed_at FROM practice_progress pp JOIN acct ON acct.pid = pp.profile_id JOIN st8 ON st8.practice_id = pp.practice_id WHERE pp.completed_at <= (SELECT t FROM params)
    UNION ALL SELECT sp.profile_id, coalesce(sp.completed_at, sp.updated_at) FROM step_progress sp JOIN acct ON acct.pid = sp.profile_id JOIN smap ON smap.step_id = sp.step_id
     WHERE sp.is_completed AND coalesce(sp.completed_at, sp.updated_at) <= (SELECT t FROM params)
  ) x GROUP BY pid),
pcert AS (SELECT a.person, min(c.created_at) AS cert_at FROM acct a JOIN certificate_issues c ON c.profile_id = a.pid
          WHERE c.program_id IN (SELECT program_id FROM t1) AND c.created_at <= (SELECT t FROM params) AND c.status = 'issued' GROUP BY 1)
SELECT 'join' AS kind, to_char(r.joined_at + interval '7 hours', 'YYYY-MM-DD') AS day, count(*) AS n FROM rep r GROUP BY 2
UNION ALL
SELECT 'start', to_char(f.first_at + interval '7 hours', 'YYYY-MM-DD'), count(*) FROM rep r JOIN fev f ON f.pid = r.pid WHERE r.nsteps > 0 GROUP BY 2
UNION ALL
SELECT 'complete', to_char(pc.cert_at + interval '7 hours', 'YYYY-MM-DD'), count(*) FROM rep r JOIN pcert pc ON pc.person = r.person
 WHERE r.nsteps > 0 AND r.is_edu GROUP BY 2`;

// The funnel by sign-up day: QUALITY_CHAIN's people and stage filters, grouped
// by the Jakarta day of joined_at and the campaign link the account signed up
// through (profiles.source_campaign_id). Weeks, the internship campaign and the
// tracked campaign links are summed from it. The rows add up to the funnel
// (checked before use).
export const FUNNEL_DAILY = QUALITY_CHAIN.slice(0, QUALITY_CHAIN.indexOf(CHAIN_SELECT)) + `
SELECT to_char(r.joined_at + interval '7 hours', 'YYYY-MM-DD') AS day, p.source_campaign_id AS campaign_id,
  count(*) AS people,
  count(*) FILTER (WHERE r.nsteps > 0) AS started,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.mo_max >= 1) AS reached_s2,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.is_edu) AS course_completers,
  count(*) FILTER (WHERE r.nsteps > 0 AND r.is_edu AND r.person IN (SELECT person FROM cert_p)) AS certified_completers
FROM rep r JOIN profiles p ON p.id = r.pid GROUP BY 1, 2 ORDER BY 1, 2`;
