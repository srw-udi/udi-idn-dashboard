// The Action AI tab: the layout of the v0.3 HTML draft (hero, headline cards,
// learner funnel + platform split, trend, next actions) with real
// figures under the Data Labs definitions (Started, Completed with certificate).
import { Header } from "@/components/Header";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { redirect } from "next/navigation";
import { hasDashboardDb, listMembers, requireRole, type Viewer } from "@/lib/session";
import { can, normalizeEmail } from "@/lib/access";
import { hiddenTabs, topTabs, trackedCampaignCodes } from "@/lib/settings";
import { homeHref } from "@/lib/tabs";
import { latestRun, type Count, type Run } from "@/lib/kpi/run";
import { LEGACY } from "@/lib/kpi/legacy";
import { STAGES, alertTotals, combine, kpis, learningGain, rankIssues } from "@/lib/kpi/combine";
import { fmtInt, fmtPct, utcToKst } from "@/lib/format";
import { sessionSeries } from "@/lib/kpi/charts";
import { trendMatches, weekToDate, weeksSince, type DailyRow, type TrendKind } from "@/lib/kpi/trend";
import { CAMPAIGN_START, actionScopes, lastDays, launchpadOnly, sinceDay } from "@/lib/kpi/actions";
import { trackedLinkScopes, type LinkScope } from "@/lib/kpi/links-store";
import { adviceText, type AdviceLang } from "@/lib/kpi/advice";
import { aiConfig } from "@/lib/ai/chat";
import { adviceFor, type StoredAdvice } from "@/lib/kpi/advice-store";
import { openTaskFor, ownerEmail, type Scope, type TaskView } from "@/lib/kpi/tasks";
import { listTasks } from "@/lib/kpi/tasks-store";
import { campaignFunnelTotals, trackedCampaigns } from "@/lib/kpi/campaigns";
import { campaignLinks, type CampaignLinks } from "@/lib/launchpad/api";
import { addTask, markTask } from "@/app/task-actions";
import { regenerateAdvice } from "@/app/advice-actions";
import { PendingButton } from "@/components/PendingButton";
import { dayWord } from "@/lib/kpi/snapshots";
import { FunnelBars, SessionBars } from "@/components/Charts";
import { biggestMove, lastTwoFull } from "@/lib/kpi/insight";
import { COHORT_STAGES, cohortMatches, cohortSince, toWeeks, type CohortRow } from "@/lib/kpi/cohort";
import type { Combined, Issue } from "@/lib/kpi/combine";
import type { Action } from "@/lib/kpi/actions";
import { FunnelTrend, TrendCharts } from "@/components/TrendCharts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;   // only the first view after a deploy computes the count

type T = ReturnType<typeof translator>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const dayLabel = (day: string, lang: Lang) =>
  new Date(day + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", timeZone: "UTC" });

type View = "overview" | "detail" | "actions";
const VIEWS: View[] = ["overview", "detail", "actions"];

const AI_OUTCOMES = ["ready", "failed", "skipped", "off"] as const;
type AiOutcome = (typeof AI_OUTCOMES)[number];

export default async function KpiPage({ searchParams }: { searchParams: Promise<{ view?: string; ai?: string }> }) {
  const { view: v, ai } = await searchParams;
  const aiOutcome = (AI_OUTCOMES as readonly string[]).includes(ai ?? "") ? (ai as AiOutcome) : null;
  const view: View = VIEWS.includes(v as View) ? (v as View) : "overview";
  const user = await requireRole("view");
  const hidden = await hiddenTabs();
  if (hidden.includes("kpi")) redirect(homeHref(hidden, (await topTabs()).order));   // Action AI hidden in /admin
  const lang = await getLang();
  const t = translator(lang);

  let run: Run | null = null;
  let failed = false;
  try {
    run = await latestRun();
  } catch (e) {
    console.error("kpi: load failed", e);
    failed = true;
  }

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner">
          {failed ? <p className="alert" role="alert">{t("kpi.loadError")}</p>
            : !run ? <p className="card-sub">{t("kpi.noData")}</p>
            : <Figures run={run} t={t} lang={lang} view={view} team={view === "actions" ? { ...(await teamData(run, user)), aiOutcome } : null}
                links={view === "overview" ? await campaignLinks() : null} tracked={view === "overview" ? (await trackedCampaignCodes()).codes : []} />}
        </div>
      </main>
    </>
  );
}

/** The AI suggestions and team tasks, read only for the Next actions view. Either failing leaves the rest of the page. */
type Team = { aiOutcome?: AiOutcome | null; links: LinkScope[]; isAdmin: boolean; aiOn: boolean; advice: StoredAdvice | null; tasks: TaskView[] | null; tasksFailed: boolean; canEdit: boolean; pics: string[] };
async function teamData(run: Run, user: Viewer): Promise<Team> {
  const quiet = (what: string) => (e: unknown) => { console.error(`kpi: ${what} failed`, e); return null; };
  const [advice, tasks, members, links] = await Promise.all([
    adviceFor(run.t).catch(quiet("AI advice")),
    hasDashboardDb() ? listTasks().catch(quiet("tasks")) : null,
    listMembers(),
    trackedLinkScopes(run).catch(quiet("campaign link actions")),
  ]);
  return { links: links ?? [], isAdmin: can(user.role, "admin"), aiOn: !!aiConfig() && hasDashboardDb(), advice, tasks, tasksFailed: hasDashboardDb() && !tasks, canEdit: !!tasks && can(user.role, "edit"), pics: members.map((m) => normalizeEmail(m.email)) };
}

function Figures({ run, t, lang, view, team, links, tracked }: { run: Run; t: T; lang: Lang; view: View; team: Team | null; links: CampaignLinks | null; tracked: string[] }) {
  const { snapshot: s, quality: q } = run;
  const scopes = actionScopes(q, run.cohort);
  const c = scopes.all.combined;
  const k = kpis(c);
  const k3 = learningGain({ launchpad: q.launchpad.paired, sumPre: q.sumPre, sumPost: q.sumPost }, LEGACY.prePost);
  const alert = alertTotals(s, LEGACY.alert.certificateOverlap);
  const { issues, actions } = scopes.all;
  const sessions = sessionSeries(q, LEGACY);
  // Shown only when the days add up to the Launchpad totals of the funnel.
  const trend = run.trend && trendMatches(run.trend, q.launchpad) ? run.trend : null;
  const day = utcToKst(run.t).slice(0, 10);
  const kstDate = (iso: string) => utcToKst(iso.replace("T", " ").replace("Z", ""));

  const top = issues.ranked[0];

  // Funnel trend: complete sign-up weeks only (the running one would read as a drop), last 12.
  const weekly = run.cohort ? toWeeks(run.cohort) : null;
  const cohortOk = !!weekly && cohortMatches(weekly, q.launchpad);
  const fullWeeks = cohortOk
    ? weekly!
        .filter((r) => Date.parse(r.week) + 7 * 864e5 <= Date.parse(day) && r.signups > 0).slice(-12)
    : [];
  const ftPanels = ([["starters", "ftrend.start"], ["reachedS2", "ftrend.s2"], ["finishers", "ftrend.fin"], ["completers", "ftrend.done"]] as const)
    .map(([s, title]) => ({ title: t(title), periods: fullWeeks.map((r) => r.week), values: fullWeeks.map((r) => r[s] / r.signups) }));

  // Headline: the internship campaign only, from its first day to the cutoff (live daily data).
  const since = (kind: "join" | "start" | "complete") => sinceDay(trend, kind, CAMPAIGN_START, day);
  const campJoin = since("join"), campStart = since("start"), campDone = since("complete");
  const campDate = dayLabel(CAMPAIGN_START, lang);

  // Card deltas: people in the last 7 days (live only; Data Labs gave totals only).
  const delta = (kind: "join" | "start" | "complete") => {
    const n = lastDays(trend, kind, day, 7);
    return n === null ? t("card.noDelta") : t("card.delta7", { n: fmtInt(n) });
  };

  // Funnel per 100 sign-ups, as in the draft.
  const R = c.signups.total ?? 0;
  const stageDefs = [
    { st: "signups", tip: t("kpi.def.signups") },
    { st: "starters", tip: t("kpi.def.starters") },
    { st: "reachedS2", tip: t("kpi.def.reachedS2") },
    { st: "finishers", tip: t("kpi.finishersNote") },
    { st: "completers", tip: t("kpi.def.completers") },
    { st: "validCompleters", tip: t("funnel.validNote", { date: kstDate(LEGACY.launchpadValidCompleters.asOf) }) },
  ] as const;
  const stepIssue = ["start", "s1", "mid", "cert", "out"];
  const funnelOf = (cc: Combined, defs: readonly (typeof stageDefs)[number][], topId: string | undefined) => {
    const base = cc.signups.total ?? 0;
    const p100 = (v: number | null) => (base && v !== null ? Math.round((v / base) * 100) : 0);
    return {
      stages: defs.map((d) => ({ name: t(`stage.${d.st}` as Key), tip: d.tip, count: fmtInt(cc[d.st].total), per100: p100(cc[d.st].total) })),
      steps: defs.slice(1).map((d, i) => {
        const from = cc[defs[i].st].total ?? 0, to = cc[d.st].total ?? 0;
        return { chip: t("step.cont", { p: fmtPct(from ? to / from : null) }), loss: t("step.lost", { n: fmtInt(from - to) }), big: topId === stepIssue[i] };
      }),
    };
  };
  const { stages: funnelStages, steps: funnelSteps } = funnelOf(c, stageDefs, top?.id);

  // The internship campaign's own funnel: Launchpad people who signed up from its first day
  // (lib/kpi/actions.ts actionScopes). No working-link check for them, so it ends at Completed.
  const camp = scopes.camp?.combined ?? null;
  const campIssues = scopes.camp?.issues ?? null;
  const campActions = scopes.camp?.actions ?? [];
  const campFunnel = camp ? funnelOf(camp, stageDefs.slice(0, 5), campIssues!.ranked[0]?.id) : null;

  // Tracked campaign links (lib/kpi/campaigns.ts): link numbers from the Launchpad API,
  // the funnel from the same sign-up-day rows as the internship campaign, by link.
  const linkFunnels = links?.state === "ok" && cohortOk
    ? trackedCampaigns(links.list, tracked).map(({ code, link }) => {
        if (!link) return { code, link, funnel: null, people: 0 };
        const tot = campaignFunnelTotals(run.cohort!, link.ids);
        const cc = launchpadOnly(tot);
        return { code, link, funnel: tot.signups > 0 ? funnelOf(cc, stageDefs.slice(0, 5), rankIssues(cc).ranked[0]?.id) : null, people: tot.signups };
      })
    : null;

  // Platform split: Launchpad live vs Legacy LMS (fixed, people only on Legacy).
  const lp = q.launchpad, lg = LEGACY.quality;
  const pf = [
    { label: t("pf.signups"), a: lp.signups, b: lg.signups.legacy, rate: false },
    { label: t("pf.start"), a: lp.starters / lp.signups, b: lg.starters.legacy / lg.signups.legacy, rate: true },
    { label: t("pf.s1"), a: lp.reachedS2 / lp.starters, b: lg.reachedS2.legacy / lg.starters.legacy, rate: true },
    { label: t("pf.comp"), a: lp.completers / lp.signups, b: lg.completers.legacy / lg.signups.legacy, rate: true },
  ];
  const startGap = Math.abs(pf[1].a - pf[1].b);

  return (
    <>
      <nav className="subtabs" aria-label={t("view.label")}>
        {VIEWS.map((v) => (
          <a key={v} href={v === "overview" ? "?" : `?view=${v}`} aria-current={view === v ? "page" : undefined}>
            {t(`view.${v}` as Key)}{v === "actions" && actions.length > 0 && <span className="count">{actions.length}</span>}
          </a>
        ))}
      </nav>

      {view === "overview" && <>
      {/* 1. Are we on track? */}
      <section className="hero" aria-live="polite">
        <p className="scope">{t("app.scope")} · {t(run.source === "live" ? "kpi.asOf" : "kpi.asOfDatalabs", { kst: utcToKst(run.t) })}</p>
        <h2 className="verdict">{campJoin === null ? t("hero.campaignNone") : t("hero.campaign", { date: campDate, n: fmtInt(campJoin) })}</h2>
        <p className="lead">
          {campJoin !== null && t("hero.campaignLead", { s: fmtInt(campStart), c: fmtInt(campDone) })}{" "}
          {actions.length > 0 && <a href="?view=actions">{t("hero.actionsLink", { n: actions.length })}</a>}
        </p>
        <p className="card-note">
          {campJoin !== null && <>{t("hero.campaignNote", { date: campDate, day: dayLabel(day, lang) })} </>}
          {t(run.source === "live" ? "kpi.sourceLive" : "kpi.sourceDatalabs")}
        </p>
      </section>


      {trend && <WeekProgress part="summary" rows={trend} cohorts={fullWeeks} day={day} t={t} lang={lang} />}


      {/* 2. Headline cards */}
      <section className="db-section kpis" aria-label={t("kpi.headline")}>
        <div className="stat-grid is-3">
          <Card label={t("kpi.signups")} def={t("kpi.def.signups")} value={fmtInt(c.signups.total)} delta={delta("join")}
                foot={t("card.foot.signups", { lp: fmtInt(c.signups.launchpad), lg: fmtInt(c.signups.legacy) })} />
          <Card label={t("kpi.starters")} def={t("kpi.def.starters")} value={fmtInt(c.starters.total)} delta={delta("start")}
                foot={t("card.foot.started", { n: fmtInt(R - (c.starters.total ?? 0)) })} />
          <Card label={t("kpi.completers")} def={t("kpi.def.completers")} value={fmtInt(c.completers.total)} delta={delta("complete")}
                foot={t("kpi.completionRate", { p: fmtPct(k.completionRate), q: fmtPct(k.completionOfStarters) })} />
        </div>
      </section>

      <section className="db-section db-grid">
        <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("chart.funnel.title")} · {t("funnel.all")}</h2>
            <p className="card-sub">{t("chart.funnel.sub")}</p>
          </div></div>
          <FunnelBars stages={funnelStages} steps={funnelSteps} bigLabel={t("flag.big")} />
        </article>
        <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("chart.funnel.title")} · {t("funnel.camp", { date: campDate })}</h2>
            <p className="card-sub">{t(campFunnel ? "funnel.campSub" : "funnel.campNone", { date: campDate })}</p>
          </div></div>
          {campFunnel && <FunnelBars stages={campFunnel.stages} steps={campFunnel.steps} bigLabel={t("flag.big")} />}
        </article>
      </section>

      {links && (links.state !== "ok" || tracked.length > 0) && (
        <section className="db-section db-grid">
          {linkFunnels ? linkFunnels.map(({ code, link, funnel }) => (
            <article className="db-card col-6" key={code}>
              <div className="card-head"><div>
                <h2 className="card-title">{t("chart.funnel.title")} · {link?.label ?? code} <span className="chip plain">{code}</span>{link && link.programs.length > 1 && <> <span className="chip plain">{t("camp.pick.multi", { n: link.programs.length })}</span></>}</h2>
                <p className="card-sub">{!link ? t("link.unknown", { code }) : t("link.sub", { code })}</p>
                {link && <p className="card-note">{t("link.totals", { opens: fmtInt(link.totals.opens), accounts: fmtInt(link.totals.accounts), joined: fmtInt(link.totals.joined) })}</p>}
              </div></div>
              {link && (funnel ? <FunnelBars stages={funnel.stages} steps={funnel.steps} bigLabel={t("flag.big")} />
                : <p className="card-sub">{t("link.empty")}</p>)}
            </article>
          )) : (
            <article className="db-card col-12">
              <h2 className="card-title">{t("link.title")}</h2>
              <p className="card-sub">{t(links.state === "off" ? "link.off" : links.state === "failed" ? "link.failed" : "funnel.campNone", { date: campDate })}</p>
            </article>
          )}
        </section>
      )}

      {fullWeeks.length > 1 && (
        <section className="db-section">
          <article className="db-card">
            <div className="card-head"><div>
              <h2 className="card-title">{t("ftrend.title")}</h2>
              <p className="card-sub">{t("ftrend.sub", { n: fullWeeks.length })}</p>
            </div></div>
            <FunnelTrend panels={ftPanels} weekOf={t("trend.weekOf")} />
          </article>
        </section>
      )}
      </>}

      {view === "detail" && <>
      {run.source === "live" && <Snapshots run={run} t={t} />}


      <section className="db-section kpis" aria-label={t("kpi.headline")}>
        <div className="stat-grid">
          <Card label={t("k.g1")} def={t("def.k.g1")} value={fmtPct(k.startRate)} delta={t("card.of", { a: fmtInt(c.starters.total), b: fmtInt(c.signups.total) })} foot={t("def.k.g1")} />
          <Card label={t("k.k1")} def={t("def.k.k1")} value={fmtPct(k.session1Completion)} delta={t("card.of", { a: fmtInt(c.reachedS2.total), b: fmtInt(c.starters.total) })} foot={t("def.k.k1")} />
          <Card label={t("k.k4")} def={t("def.k.k4")} value={fmtPct(k.workingLinkRate)} delta={t("card.of", { a: fmtInt(c.validCompleters.total), b: fmtInt(c.completers.total) })} foot={t("def.k.k4")} />
          <Card label={t("k.k3")} def={t("def.k.k3")} value={fmtPct(k3)} delta={t("card.paired", { n: fmtInt(c.paired.total) })} foot={t("def.k.k3")} />
        </div>
      </section>

      {trend && <WeekProgress part="table" rows={trend} cohorts={fullWeeks} day={day} t={t} lang={lang} />}


      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("pf.title")}</h2>
            <p className="card-sub">{t("pf.sub")}</p>
          </div></div>
          <div className="table-wrap">
            <table className="pf-table">
              <thead><tr><th scope="col"><span className="vh">{t("pf.metric")}</span></th><th scope="col">Launchpad</th><th scope="col">Legacy LMS</th><th scope="col" className="num">{t("pf.gap")}</th></tr></thead>
              <tbody>
                {pf.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {[r.a, r.b].map((v, i) => (
                      <td key={i}>
                        <span className="rate-num">{r.rate ? fmtPct(v) : fmtInt(v)}</span>
                        {r.rate && <span className="mini" aria-hidden="true"><span style={{ width: `${Math.round(v * 100)}%` }} /></span>}
                      </td>
                    ))}
                    <td className="num">{r.rate ? <span className="gap-plain">{fmtPct(Math.abs(r.a - r.b))}</span> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="card-note">{t(startGap >= 0.1 ? "pf.noteGap" : "pf.noteNone", { gap: fmtPct(startGap) })}</p>
        </article>
      </section>

      {weekly && <CohortFunnel rows={weekly} ok={cohortOk} day={day} t={t} lang={lang} />}


      {/* 4. Trend */}
      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("trend.title")}</h2>
            <p className="card-sub">{t(trend ? "trend.sub" : run.trend ? "trend.mismatch" : "trend.none")}</p>
          </div></div>
          {trend && (
            <TrendCharts rows={trend} cutoffDay={day} labels={{
              grains: { day: t("trend.daily"), week: t("trend.weekly"), month: t("trend.monthly") },
              weekOf: t("trend.weekOf"),
              windowTotal: { day: t("trend.total.day"), week: t("trend.total.week"), month: t("trend.total.month") },
              titles: {
                day: { join: t("trend.join.day"), start: t("trend.start.day"), complete: t("trend.complete.day") },
                week: { join: t("trend.join.week"), start: t("trend.start.week"), complete: t("trend.complete.week") },
                month: { join: t("trend.join.month"), start: t("trend.start.month"), complete: t("trend.complete.month") },
              },
            }} />
          )}
        </article>
      </section>

      {/* 5. Program scorecard: Action AI Track 1 now; the draft's other programs stay empty until they exist */}
      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("score.title")}</h2>
            <p className="card-sub">{t("score.sub")}</p>
          </div></div>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr>
                <th>{t("col.program")}</th><th className="num">{t("kpi.signups")}</th><th className="num">{t("kpi.starters")}</th>
                <th className="num">{t("kpi.completers")}</th><th className="num">{t("k.g1")}</th><th className="num">{t("col.completionRate")}</th>
              </tr></thead>
              <tbody>
                <tr>
                  <td data-label={t("col.program")}><b>Action AI Track 1</b></td>
                  <td className="num" data-label={t("kpi.signups")}>{fmtInt(c.signups.total)}</td>
                  <td className="num" data-label={t("kpi.starters")}>{fmtInt(c.starters.total)}</td>
                  <td className="num" data-label={t("kpi.completers")}>{fmtInt(c.completers.total)}</td>
                  <td className="num" data-label={t("k.g1")}>{fmtPct(k.startRate)}</td>
                  <td className="num" data-label={t("col.completionRate")}>{fmtPct(k.completionRate)}</td>
                </tr>
                {["Startup University", "School", "Future Ready Talent", "Working Professional"].map((name) => (
                  <tr key={name} className="is-empty">
                    <td data-label={t("col.program")}>{name}</td>
                    {[0, 1, 2, 3, 4].map((i) => <td key={i} className="num muted">–</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="card-note">{t("score.note")}</p>
        </article>
      </section>

      {/* 7. Sessions and the Slack post */}
      <section className="db-section db-grid">
        <article className="db-card col-7">
          <div className="card-head"><div>
            <h2 className="card-title">{t("chart.sessions.title")}</h2>
            <p className="card-sub">{t("chart.sessions.sub")}</p>
          </div></div>
          <SessionBars points={sessions} labels={["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", t("chart.finished")]} keptLabel={(p) => t("chart.kept", { p })} />
        </article>
        <article className="db-card col-5">
          <div className="card-head"><div>
            <h2 className="card-title">{t("alert.title")}</h2>
            <p className="card-sub">{t("alert.sub", { kst: utcToKst(s.t) })}</p>
          </div></div>
          <table className="pf-table">
            <thead><tr><th></th><th className="num">Launchpad</th><th className="num">Track 1</th><th className="num">{t("funnel.total")}</th></tr></thead>
            <tbody>
              <tr><th>{t("alert.participants")}</th><td className="num">{fmtInt(s.lpParticipants)}</td><td className="num">{fmtInt(s.track1Participants)}</td><td className="num"><b>{fmtInt(alert.participants)}</b></td></tr>
              <tr><th>{t("alert.graduates")}</th><td className="num">{fmtInt(s.lpGraduates)}</td><td className="num">{fmtInt(s.track1Graduates)}</td><td className="num"><b>{fmtInt(alert.graduates)}</b></td></tr>
              <tr><th>{t("alert.certificates")}</th><td className="num">{fmtInt(s.lpCertificates)}</td><td className="num">{fmtInt(s.track1Certificates)}</td><td className="num"><b>{fmtInt(alert.certificates)}</b></td></tr>
            </tbody>
          </table>
        </article>
      </section>

      {/* 8. Detail for matching with Data Labs */}
      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("funnel.tableTitle")}</h2>
            <p className="card-sub">{t("funnel.sub")}</p>
          </div></div>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr>
                <th>{t("funnel.stage")}</th><th className="num">Launchpad</th><th className="num">Legacy LMS</th>
                <th className="num">{t("funnel.adjustment")}</th><th className="num">{t("funnel.total")}</th><th className="num">{t("funnel.share")}</th>
              </tr></thead>
              <tbody>
                {STAGES.map((st) => (
                  <tr key={st}>
                    <td data-label={t("funnel.stage")}>{t(`stage.${st}` as Key)}{st === "validCompleters" && " *"}</td>
                    <td className="num" data-label="Launchpad">{fmtInt(c[st].launchpad)}</td>
                    <td className="num" data-label="Legacy LMS">{fmtInt(c[st].legacy)}</td>
                    <td className="num" data-label={t("funnel.adjustment")}>{c[st].adjustment > 0 ? "+" : ""}{fmtInt(c[st].adjustment)}</td>
                    <td className="num" data-label={t("funnel.total")}><b>{fmtInt(c[st].total)}</b></td>
                    <td className="num" data-label={t("funnel.share")}>{fmtPct(c[st].total !== null && R ? c[st].total! / R : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="card-note">* {t("funnel.validNote", { date: kstDate(LEGACY.launchpadValidCompleters.asOf) })}</p>
          <p className="card-note">{t("funnel.legacyNote", { date: kstDate(LEGACY.asOf) })}</p>
        </article>
      </section>

      </>}

      {view === "actions" && <>
      {/* 6. Next actions: the AI read, all time and the internship campaign, the campaign links chosen in /admin, then the team's tasks */}
      {team && <AiSummary advice={team.advice} state={!team.aiOn ? "off" : run.source === "live" ? "waiting" : "datalabs"} admin={team.isAdmin} outcome={team.aiOutcome ?? null} t={t} lang={lang} />}
      <section className="db-section db-grid">
        <ActionList scope="all" title={`${t("actions.title")} · ${t("funnel.all")}`} sub={t("actions.sub")} actions={actions} cert={issues.cert} t={t} lang={lang} team={team} />
        {campIssues
          ? <ActionList scope="camp" title={`${t("actions.title")} · ${t("funnel.camp", { date: campDate })}`} sub={t("actions.campSub", { date: campDate })} actions={campActions} cert={campIssues.cert} t={t} lang={lang} team={team} />
          : <article className="db-card col-6"><h2 className="card-title">{t("funnel.camp", { date: campDate })}</h2><p className="card-sub">{t("funnel.campNone", { date: campDate })}</p></article>}
      </section>
      {team && team.links.length > 0 && (
        <section className="db-section db-grid">
          {team.links.map((l) => (
            <ActionList key={l.code} scope={`link:${l.code}`} title={`${t("actions.title")} · ${l.label ?? l.code}`} sub={t("actions.linkSub", { code: l.code })}
              actions={l.scope.actions} cert={l.scope.issues.cert} t={t} lang={lang} team={team} />
          ))}
        </section>
      )}
      {team && <TaskList team={team} t={t} lang={lang} />}

      </>}

      <footer className="foot">
        <p>{t("foot.source", { at: utcToKst(run.computedAt.replace("T", " ").slice(0, 19)) + " KST" })}</p>
      </footer>
    </>
  );
}

const KINDS: [TrendKind, Key][] = [["join", "kpi.signups"], ["start", "kpi.starters"], ["complete", "kpi.completers"]];
const spanLabel = (from: string, to: string, lang: Lang) => {
  const f = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return from === to ? f(from) : `${f(from)} – ${f(to)}`;
};

/** "▲ +5 (+50%)" with a direction class, or null when nothing changed. */
function change(now: number, prev: number) {
  const d = now - prev;
  if (d === 0) return null;
  const pct = prev ? ` (${d > 0 ? "+" : "−"}${fmtPct(Math.abs(d) / prev, 0)})` : "";
  return { cls: d > 0 ? "is-up" : "is-down", text: `${d > 0 ? "▲ +" : "▼ −"}${fmtInt(Math.abs(d))}${pct}` };
}

/** Is this week going up or down: week-to-date against the same days of last week, then every campaign week. */
function WeekProgress({ rows, cohorts, day, t, lang, part }: { rows: DailyRow[]; cohorts: CohortRow[]; day: string; t: T; lang: Lang; part: "summary" | "table" }) {
  // Full days only: the cutoff day is still running, so the cards end the day before
  // (on a Monday that compares the whole of last week with the week before).
  const lastFull = new Date(Date.parse(day + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const w = weekToDate(rows, lastFull);
  const weeks = weeksSince(rows, CAMPAIGN_START, day);
  const big = biggestMove(w.n);
  const [lw, pw] = lastTwoFull(weeks);
  const [cw, cp] = cohorts.slice(-2).reverse();
  const rate = (r: CohortRow, s: "starters") => r[s] / r.signups;
  const pp = (a: number, b: number) => {
    const d = Math.round((a - b) * 1000) / 10;
    return d === 0 ? t("insight.same") : t("cohort.pp", { d: `${d > 0 ? "▲ +" : "▼ −"}${Math.abs(d).toFixed(1)}` });
  };
  if (part === "table") return (
    <section className="db-section">
      <WeekTable weeks={weeks} t={t} lang={lang} />
    </section>
  );
  return (
    <section className="db-section kpis" aria-label={t("week.title")}>
      <div className="card-head"><div>
        <h2 className="card-title">{t("week.title")}</h2>
        <p className="card-sub">{t("week.sub", { now: spanLabel(w.now.from, w.now.to, lang), prev: spanLabel(w.prev.from, w.prev.to, lang) })}</p>
      </div></div>
      <article className="db-card insight">
        <h3 className="card-title">{t("insight.title")}</h3>
        <ul className="insight-list">
          <li>
            {t("insight.weekLead")}{" "}
            {KINDS.map(([k, label], i) => {
              const ch = change(w.n[k].now, w.n[k].prev);
              const item = <>{t(label)} <span className={ch?.cls}>{ch ? ch.text : t("insight.same")}</span></>;
              return <span key={k}>{i > 0 && " · "}{k === big ? <b>{item}</b> : item}</span>;
            })}
          </li>
          {lw && pw && (() => {
            const ch = change(lw.join, pw.join);
            return <li>{t("insight.lastWeek", { n: fmtInt(lw.join), chg: ch ? ch.text : t("insight.same") })}</li>;
          })()}
          {cw && cp && (
            <li>{t("insight.cohort", { s: fmtPct(rate(cw, "starters")), c1: pp(rate(cw, "starters"), rate(cp, "starters")) })}</li>
          )}
        </ul>
      </article>
      <div className="stat-grid is-3">
        {KINDS.map(([k, label]) => {
          const ch = change(w.n[k].now, w.n[k].prev);
          return (
            <article className="stat-card" key={k}>
              <div className="stat-top"><span className="stat-label">{t(label)}</span></div>
              <p className="stat-num">{fmtInt(w.n[k].now)}</p>
              <p className={`stat-delta ${ch?.cls ?? ""}`}>{ch ? t("week.change", { d: ch.text }) : t("week.flat")}</p>
              <p className="stat-foot">{t("week.lastWeek", { n: fmtInt(w.n[k].prev) })}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function WeekTable({ weeks, t, lang }: { weeks: ReturnType<typeof weeksSince>; t: T; lang: Lang }) {
  return (
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("week.tableTitle")}</h2>
          <p className="card-sub">{t("week.tableSub")}</p>
        </div></div>
        <div className="table-wrap">
          <table className="db-table">
            <thead><tr>
              <th>{t("week.col.week")}</th>
              {KINDS.map(([k, label]) => [
                <th key={k} className="num">{t(label)}</th>,
                <th key={k + "c"} className="num">{t("week.col.change")}</th>,
              ])}
            </tr></thead>
            <tbody>
              {weeks.map((x, i) => {
                const prev = weeks[i - 1];
                const running = x.days < 7;
                return (
                  <tr key={x.week}>
                    <td data-label={t("week.col.week")}>
                      {dayLabel(x.week, lang)}{running && <span className="muted"> · {t("week.soFar", { n: x.days })}</span>}
                    </td>
                    {KINDS.map(([k, label]) => {
                      const ch = prev && !running ? change(x[k], prev[k]) : null;
                      return [
                        <td key={k} className="num" data-label={t(label)}>{fmtInt(x[k])}</td>,
                        <td key={k + "c"} className={`num ${ch?.cls ?? "muted"}`} data-label={t("week.col.change")}>{ch ? ch.text : "–"}</td>,
                      ];
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="card-note">{t("week.tableNote")}</p>
      </article>
  );
}

/** The funnel by sign-up week since the campaign: share of each week's sign-ups at every stage, and the change in points. */
function CohortFunnel({ rows, ok, day, t, lang }: { rows: CohortRow[]; ok: boolean; day: string; t: T; lang: Lang }) {
  const weeks = cohortSince(rows, CAMPAIGN_START);
  const days = (w: string) => Math.min(7, Math.round((Date.parse(day) - Date.parse(w)) / 864e5) + 1);
  const rate = (r: CohortRow, s: (typeof COHORT_STAGES)[number]) => (r.signups ? r[s] / r.signups : null);
  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("cohort.title")}</h2>
          <p className="card-sub">{t(ok ? "cohort.sub" : "cohort.mismatch")}</p>
        </div></div>
        {ok && <>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr>
                <th>{t("week.col.week")}</th>
                {COHORT_STAGES.map((s) => <th key={s} className="num">{t(`stage.${s}` as Key)}</th>)}
              </tr></thead>
              <tbody>
                {weeks.map((r, i) => {
                  const prev = weeks[i - 1];
                  const d = days(r.week);
                  return (
                    <tr key={r.week}>
                      <td data-label={t("week.col.week")}>
                        {dayLabel(r.week, lang)}{d < 7 && <span className="muted"> · {t("week.soFar", { n: d })}</span>}
                      </td>
                      <td className="num" data-label={t("stage.signups")}><span className="rate-num">{fmtInt(r.signups)}</span></td>
                      {COHORT_STAGES.slice(1).map((s) => {
                        const now = rate(r, s), was = prev && d === 7 ? rate(prev, s) : null;   // a running week is not compared
                        const dp = now !== null && was !== null ? Math.round((now - was) * 1000) / 10 : null;
                        return (
                          <td key={s} className="num" data-label={t(`stage.${s}` as Key)}>
                            <span className="rate-num">{fmtPct(now)}</span>
                            <span className="cell-sub">
                              {fmtInt(r[s])}
                              {dp !== null && dp !== 0 && <> · <span className={dp > 0 ? "is-up" : "is-down"}>{t("cohort.pp", { d: `${dp > 0 ? "▲ +" : "▼ −"}${Math.abs(dp).toFixed(1)}` })}</span></>}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="card-note">{t("cohort.note")}</p>
        </>}
      </article>
    </section>
  );
}

/** The official post the page uses, between the post before it and the hourly count. */
function Snapshots({ run, t }: { run: Run; t: T }) {
  const now = new Date();
  const totals = (q: Count["quality"]) =>
    combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  const cols = [
    run.previous && { key: "previous", t: run.previous.t, c: totals(run.previous.quality), role: t("snap.previous") },
    { key: "official", t: run.t, c: totals(run.quality), role: t("snap.official") },
    run.live && { key: "live", t: run.live.t, c: totals(run.live.quality), role: t("snap.live") },
  ].filter((x) => !!x);
  const at = (u: string) => {
    const d = dayWord(u, now);
    return t("snap.at", { day: d === "today" ? t("when.today") : d === "yesterday" ? t("when.yesterday") : d, hm: utcToKst(u).slice(11, 16) });
  };
  const rows = [["signups", "kpi.signups"], ["starters", "kpi.starters"], ["completers", "kpi.completers"], ["finishers", "kpi.finishers"]] as const;
  const change = (a: number | null, b: number | null) => (a === null || b === null ? "" : (a - b >= 0 ? "+" : "−") + fmtInt(Math.abs(a - b)));

  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("snap.title")}</h2>
          <p className="card-sub">{t(run.live ? "snap.sub" : "snap.subNoLive", { kst: utcToKst(run.t).slice(11, 16) })}</p>
        </div></div>
        <div className="table-wrap">
          <table className="pf-table snap-table">
            <thead><tr>
              <th scope="col"><span className="vh">{t("snap.metric")}</span></th>
              {cols.map((x) => (
                <th scope="col" key={x.key} className={`num snap-${x.key}`}>
                  <span className="snap-at">{at(x.t)}</span>
                  <span className="snap-role">{x.role}</span>
                </th>
              ))}
            </tr></thead>
            <tbody>
              {rows.map(([st, label]) => (
                <tr key={st}>
                  <th scope="row">{t(label)}</th>
                  {cols.map((x, i) => (
                    <td key={x.key} className={`num snap-${x.key}`}>
                      <span className="snap-num">{fmtInt(x.c[st].total)}</span>
                      {i > 0 && <span className="snap-delta">{change(x.c[st].total, cols[i - 1].c[st].total)}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cols.length > 1 && <p className="card-note">{t("snap.deltaNote")}</p>}
      </article>
    </section>
  );
}

/** The AI read of this Slack post's figures; without one, says the standard suggestions are shown. */
function AiSummary({ advice, state, admin, outcome, t, lang }: { advice: StoredAdvice | null; state: "off" | "waiting" | "datalabs"; admin: boolean; outcome: AiOutcome | null; t: T; lang: Lang }) {
  return (
    <section className="db-section">
      <article className="db-card ai-card">
        <div className="card-head">
          <div><h2 className="card-title">{t("ai.title")} <span className="chip plain ai-chip">{t("ai.badge")}</span></h2></div>
          {admin && state === "waiting" && (
            <form action={regenerateAdvice}>
              <PendingButton label={t(advice ? "ai.regenerate" : "ai.generate")} pendingLabel={t("ai.generating")} title={t("ai.regenerateHint")} />
            </form>
          )}
        </div>
        {outcome && <p className={outcome === "ready" ? "empty-ok" : "alert"} role="status">{t(`ai.outcome.${outcome}` as Key)}</p>}
        {advice ? <>
          <p className="ai-summary">{advice.advice.summary[lang as AdviceLang]}</p>
          <p className="card-note">{t("ai.note", { model: advice.model, kst: utcToKst(advice.t) })}</p>
        </> : <p className="card-sub">{t(state === "off" ? "ai.off" : state === "waiting" ? "ai.none" : "ai.noneDatalabs")}</p>}
      </article>
    </section>
  );
}

function ActionList({ scope, title, sub, actions, cert, t, lang, team }: { scope: Scope; title: string; sub: string; actions: Action[]; cert: Issue; t: T; lang: Lang; team: Team | null }) {
  return (
    <article className="db-card col-6">
      <div className="card-head">
        <div><h2 className="card-title">{title}</h2><p className="card-sub">{sub}</p></div>
        {actions.length > 0 && <p className="card-sub">{t("actions.count", { n: actions.length })}</p>}
      </div>
      {actions.length === 0 ? <p className="empty-ok">{t("actions.empty")}</p> : (
        <ol className="actions">
          {actions.map((a, i) => {
            const ai = adviceText(team?.advice?.advice ?? null, scope, a.id, lang as AdviceLang);
            const todo = ai ?? t(`act.${a.id}.action` as Key);
            const task = team?.tasks ? openTaskFor(team.tasks, scope, a.id) : null;
            return (
              <li className="act" key={a.id}>
                <span className="act-num" aria-hidden="true">{i + 1}</span>
                <div className="act-body">
                  <div className="act-meta">
                    <span className="act-subject">{t(`act.${a.id}.title` as Key)}</span>
                    <span className={`chip st-${a.priority === "High" ? "bad" : "warn"}`}>{t(`prio.${a.priority}` as Key)}</span>
                    <span className="chip plain">{t(`owner.${a.owner}` as Key)}</span>
                  </div>
                  <div className="act-cols">
                    <div><p className="act-k">{t("act.happening")}</p><p className="act-v">{t(`act.${a.id}.finding` as Key, { n: fmtInt(a.n), p: fmtPct(a.rate), base: fmtInt(a.base) })}</p></div>
                    <div className="do">
                      <p className="act-k">{t(ai ? "act.aiSuggests" : "act.recommended")}{ai && <span className="chip plain ai-chip">{t("ai.badge")}</span>}</p>
                      <p className="act-v">{todo}</p>
                    </div>
                  </div>
                  {task ? <p className="act-task"><span className="chip st-ok">{t("task.taken", { pic: picName(task.pic) })}</span></p>
                    : team?.canEdit && (
                    <details className="task-new">
                      <summary>{t("task.make")}</summary>
                      <form action={addTask} className="deal-form">
                        <input type="hidden" name="scope" value={scope} />
                        <input type="hidden" name="issueId" value={a.id} />
                        {ai && <input type="hidden" name="adviceT" value={team.advice!.t} />}
                        <label className="field"><span className="filter-label">{t("task.title")} *</span>
                          <input name="title" required maxLength={200} defaultValue={t(`act.${a.id}.title` as Key)} /></label>
                        <label className="field"><span className="filter-label">{t("task.detail")}</span>
                          <textarea name="detail" rows={3} maxLength={2000} defaultValue={todo} /></label>
                        <div className="task-row">
                          <label className="field"><span className="filter-label">{t("task.pic")}</span>
                            <span className="select-wrap"><select name="pic" defaultValue={team.pics.includes(ownerEmail(a.owner)) ? ownerEmail(a.owner) : team.pics[0]}>
                              {team.pics.map((p) => <option key={p} value={p}>{p}</option>)}
                            </select></span></label>
                          <button type="submit" className="btn btn-inline">{t("task.add")}</button>
                        </div>
                      </form>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="card-note">{t("issues.cert", { n: fmtInt(cert.n), p: fmtPct(cert.rate) })}</p>
    </article>
  );
}

const picName = (email: string) => email.split("@")[0].replace(/^./, (ch) => ch.toUpperCase());

/** The team's tasks taken on from next actions: open first, then done in the last 30 days. */
function TaskList({ team, t, lang }: { team: Team; t: T; lang: Lang }) {
  const tasks = team.tasks;
  const open = tasks?.filter((x) => x.status === "open").length ?? 0;
  const date = (d: Date) => d.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t("task.listTitle")}</h2>
            <p className="card-sub">{!tasks ? t(team.tasksFailed ? "task.loadError" : "task.noDb") : tasks.length === 0 ? t(team.canEdit ? "task.emptyEditor" : "task.emptyViewer") : t("task.listSub", { n: open })}</p>
          </div>
        </div>
        {tasks && tasks.length > 0 && (
          <ul className="task-list">
            {tasks.map((x) => (
              <li key={x.id} className={x.status === "done" ? "task is-done" : "task"}>
                {team.canEdit ? (
                  <form action={markTask}>
                    <input type="hidden" name="id" value={x.id} />
                    <input type="hidden" name="done" value={x.status === "done" ? "0" : "1"} />
                    <button type="submit" className="task-check" aria-pressed={x.status === "done"} aria-label={t(x.status === "done" ? "task.reopen" : "task.done")} title={t(x.status === "done" ? "task.reopen" : "task.done")}>{x.status === "done" ? "✓" : ""}</button>
                  </form>
                ) : <span className="task-check" aria-hidden="true">{x.status === "done" ? "✓" : ""}</span>}
                <div className="task-body">
                  <p className="task-title">{x.title}</p>
                  {x.detail && <p className="act-v">{x.detail}</p>}
                  <p className="card-note">
                    {t("task.meta", { pic: picName(x.pic), by: picName(x.createdBy), date: date(x.createdAt) })}
                    {x.status === "done" && x.doneAt && <> · {t("task.doneMeta", { by: picName(x.doneBy ?? ""), date: date(x.doneAt) })}</>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </article>
    </section>
  );
}

function Card({ label, def, value, delta, foot }: { label: string; def: string; value: string; delta: string; foot: string }) {
  return (
    <article className="stat-card">
      <div className="stat-top"><span className="stat-label" title={def}>{label}</span></div>
      <p className="stat-num">{value}</p>
      <p className="stat-delta">{delta}</p>
      <p className="stat-foot">{foot}</p>
    </article>
  );
}
