// The Action AI tab: the layout of the v0.3 HTML draft (hero, headline cards,
// learner funnel + platform split, trend, next actions) with real
// figures under the Data Labs definitions (Started, Completed with certificate).
import { Header } from "@/components/Header";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { latestRun, type Count, type Run } from "@/lib/kpi/run";
import { LEGACY } from "@/lib/kpi/legacy";
import { STAGES, alertTotals, combine, kpis, learningGain, rankIssues } from "@/lib/kpi/combine";
import { fmtInt, fmtPct, utcToKst } from "@/lib/format";
import { sessionSeries } from "@/lib/kpi/charts";
import { trendMatches } from "@/lib/kpi/trend";
import { lastDays, nextActions, sinceDay } from "@/lib/kpi/actions";
import { dayWord } from "@/lib/kpi/snapshots";
import { FunnelBars, SessionBars } from "@/components/Charts";
import { TrendCharts } from "@/components/TrendCharts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;   // only the first view after a deploy computes the count

type T = ReturnType<typeof translator>;

/** The internship campaign started on 28 Oct 2026 (Jakarta); the headline counts from that day. */
const CAMPAIGN_START = "2026-10-28";
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const dayLabel = (day: string, lang: Lang) =>
  new Date(day + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", timeZone: "UTC" });

export default async function KpiPage() {
  const user = await requireRole("view");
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
            : <Figures run={run} t={t} lang={lang} />}
        </div>
      </main>
    </>
  );
}

function Figures({ run, t, lang }: { run: Run; t: T; lang: Lang }) {
  const { snapshot: s, quality: q } = run;
  const c = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  const k = kpis(c);
  const k3 = learningGain({ launchpad: q.launchpad.paired, sumPre: q.sumPre, sumPost: q.sumPost }, LEGACY.prePost);
  const alert = alertTotals(s, LEGACY.alert.certificateOverlap);
  const issues = rankIssues(c);
  const actions = nextActions(issues);
  const sessions = sessionSeries(q, LEGACY);
  // Shown only when the days add up to the Launchpad totals of the funnel.
  const trend = run.trend && trendMatches(run.trend, q.launchpad) ? run.trend : null;
  const day = utcToKst(run.t).slice(0, 10);
  const kstDate = (iso: string) => utcToKst(iso.replace("T", " ").replace("Z", ""));

  const top = issues.ranked[0];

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
  const per100 = (v: number | null) => (R && v !== null ? Math.round((v / R) * 100) : 0);
  const stageDefs = [
    { st: "signups", tip: t("kpi.def.signups") },
    { st: "starters", tip: t("kpi.def.starters") },
    { st: "reachedS2", tip: t("kpi.def.reachedS2") },
    { st: "finishers", tip: t("kpi.finishersNote") },
    { st: "completers", tip: t("kpi.def.completers") },
    { st: "validCompleters", tip: t("funnel.validNote", { date: kstDate(LEGACY.launchpadValidCompleters.asOf) }) },
  ] as const;
  const funnelStages = stageDefs.map((d) => ({
    name: t(`stage.${d.st}` as Key), tip: d.tip, count: fmtInt(c[d.st].total), per100: per100(c[d.st].total),
  }));
  const stepIssue = ["start", "s1", "mid", "cert", "out"];
  const funnelSteps = stageDefs.slice(1).map((d, i) => {
    const from = c[stageDefs[i].st].total ?? 0, to = c[d.st].total ?? 0;
    return {
      chip: t("step.cont", { p: fmtPct(from ? to / from : null) }),
      loss: t("step.lost", { n: fmtInt(from - to) }),
      big: top?.id === stepIssue[i],
    };
  });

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
      {/* 1. Are we on track? */}
      <section className="hero" aria-live="polite">
        <p className="scope">{t("app.scope")} · {t(run.source === "live" ? "kpi.asOf" : "kpi.asOfDatalabs", { kst: utcToKst(run.t) })}</p>
        <h2 className="verdict">{campJoin === null ? t("hero.campaignNone") : t("hero.campaign", { date: campDate, n: fmtInt(campJoin) })}</h2>
        <p className="lead">
          {campJoin !== null && t("hero.campaignLead", { s: fmtInt(campStart), c: fmtInt(campDone) })}{" "}
          {actions.length > 0 && <a href="#actions">{t("hero.actionsLink", { n: actions.length })}</a>}
        </p>
        <p className="card-note">
          {campJoin !== null && <>{t("hero.campaignNote", { date: campDate, day: dayLabel(day, lang) })} </>}
          {t(run.source === "live" ? "kpi.sourceLive" : "kpi.sourceDatalabs")}
        </p>
      </section>

      {run.source === "live" && <Snapshots run={run} t={t} />}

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
        <div className="stat-grid">
          <Card label={t("k.g1")} def={t("def.k.g1")} value={fmtPct(k.startRate)} delta={t("card.of", { a: fmtInt(c.starters.total), b: fmtInt(c.signups.total) })} foot={t("def.k.g1")} />
          <Card label={t("k.k1")} def={t("def.k.k1")} value={fmtPct(k.session1Completion)} delta={t("card.of", { a: fmtInt(c.reachedS2.total), b: fmtInt(c.starters.total) })} foot={t("def.k.k1")} />
          <Card label={t("k.k4")} def={t("def.k.k4")} value={fmtPct(k.workingLinkRate)} delta={t("card.of", { a: fmtInt(c.validCompleters.total), b: fmtInt(c.completers.total) })} foot={t("def.k.k4")} />
          <Card label={t("k.k3")} def={t("def.k.k3")} value={fmtPct(k3)} delta={t("card.paired", { n: fmtInt(c.paired.total) })} foot={t("def.k.k3")} />
        </div>
      </section>

      {/* 3. Funnel and platform split */}
      <section className="db-section db-grid">
        <article className="db-card col-7">
          <div className="card-head"><div>
            <h2 className="card-title">{t("chart.funnel.title")}</h2>
            <p className="card-sub">{t("chart.funnel.sub")}</p>
          </div></div>
          <FunnelBars stages={funnelStages} steps={funnelSteps} bigLabel={t("flag.big")} />
        </article>
        <article className="db-card col-5">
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

      {/* 6. Next actions */}
      <section className="db-section" id="actions">
        <article className="db-card">
          <div className="card-head">
            <div><h2 className="card-title">{t("actions.title")}</h2><p className="card-sub">{t("actions.sub")}</p></div>
            {actions.length > 0 && <p className="card-sub">{t("actions.count", { n: actions.length })}</p>}
          </div>
          {actions.length === 0 ? <p className="empty-ok">{t("actions.empty")}</p> : (
            <ol className="actions">
              {actions.map((a, i) => (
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
                      <div className="do"><p className="act-k">{t("act.recommended")}</p><p className="act-v">{t(`act.${a.id}.action` as Key)}</p></div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="card-note">{t("issues.cert", { n: fmtInt(issues.cert.n), p: fmtPct(issues.cert.rate) })}</p>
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

      <footer className="foot">
        <p>{t("foot.source", { at: utcToKst(run.computedAt.replace("T", " ").slice(0, 19)) + " KST" })}</p>
      </footer>
    </>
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
