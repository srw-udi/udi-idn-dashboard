// The Action AI tab: the layout of the v0.3 HTML draft (hero, headline cards,
// learner funnel + platform split, trend, scorecard, next actions) with real
// figures under the Data Labs definitions (Started, Completed with certificate).
import { Header } from "@/components/Header";
import { getLang, translator, type Key } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { latestRun, type Run } from "@/lib/kpi/run";
import { LEGACY } from "@/lib/kpi/legacy";
import { BENCHMARKS, STAGES, alertTotals, combine, kpis, learningGain, rankIssues, status, type Status } from "@/lib/kpi/combine";
import { fmtInt, fmtPct, utcToKst } from "@/lib/format";
import { sessionSeries } from "@/lib/kpi/charts";
import { trendMatches } from "@/lib/kpi/trend";
import { lastDays, nextActions } from "@/lib/kpi/actions";
import { FunnelBars, SessionBars } from "@/components/Charts";
import { TrendCharts } from "@/components/TrendCharts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;   // only the first view after a deploy computes the count

type T = ReturnType<typeof translator>;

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
      <Header lang={lang} user={user} current="kpi" />
      <main className="db-main">
        <div className="db-inner">
          {failed ? <p className="alert" role="alert">{t("kpi.loadError")}</p>
            : !run ? <p className="card-sub">{t("kpi.noData")}</p>
            : <Figures run={run} t={t} />}
        </div>
      </main>
    </>
  );
}

// Data Labs status words → the draft's chip colours.
const CHIP: Record<Status, "ok" | "warn" | "bad" | "none"> = { good: "ok", watch: "warn", room: "warn", risk: "bad", none: "none" };
const WORST: Status[] = ["risk", "room", "watch", "good", "none"];

function Chip({ st, t }: { st: Status; t: T }) {
  return <span className={`chip st-${CHIP[st]}`}>{t(`st.${st}` as Key)}</span>;
}

function Figures({ run, t }: { run: Run; t: T }) {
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

  const score: { key: Key; cur: number | null; bench: number | null; st: Status }[] = [
    { key: "k.g1", cur: k.startRate, bench: BENCHMARKS.g1, st: status(k.startRate, BENCHMARKS.g1, "goal") },
    { key: "k.k1", cur: k.session1Completion, bench: BENCHMARKS.k1, st: status(k.session1Completion, BENCHMARKS.k1, "goal") },
    { key: "k.g2", cur: k.measurementRate, bench: BENCHMARKS.g2, st: status(k.measurementRate, BENCHMARKS.g2, "goal") },
    { key: "k.k3", cur: k3, bench: BENCHMARKS.k3, st: status(k3, BENCHMARKS.k3, "goal") },
    { key: "k.k4", cur: k.workingLinkRate, bench: null, st: status(k.workingLinkRate, null, "none") },
  ];
  const stOf = (key: Key) => score.find((r) => r.key === key)!;
  const worst = WORST.find((w) => score.some((r) => r.st === w)) ?? "none";
  const attention = score.filter((r) => r.st === "risk" || r.st === "room" || r.st === "watch").length;
  const top = issues.ranked[0];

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
        <h2 className="verdict">{attention ? t("hero.verdict", { n: attention, total: score.length }) : t("hero.verdictGood")}</h2>
        <p className="lead">
          {top && t("hero.why", { n: fmtInt(top.n), what: t(`issues.${top.id}` as Key).toLowerCase(), p: fmtPct(top.rate) })}{" "}
          {actions.length > 0 && <a href="#actions">{t("hero.actionsLink", { n: actions.length })}</a>}
        </p>
        <div className="prog-strip">
          <span className={`prog-chip st-${CHIP[worst]}`}><span className="dot" aria-hidden="true" />Action AI Track 1<span className="st">{t(`st.${worst}` as Key)}</span></span>
        </div>
        <p className="card-note">{t(run.source === "live" ? "kpi.sourceLive" : "kpi.sourceDatalabs")}</p>
      </section>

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
          {(["k.g1", "k.k1", "k.k4", "k.k3"] as Key[]).map((key) => {
            const r = stOf(key);
            return (
              <Card key={key} label={t(key)} def={t(`def.${key}` as Key)} value={fmtPct(r.cur)} chip={<Chip st={r.st} t={t} />}
                    delta={r.bench === null ? t("status.minLine") : t("card.bench", { b: fmtPct(r.bench) })}
                    foot={t(`def.${key}` as Key)} />
            );
          })}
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

      {/* 5. Scorecard */}
      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("score.title")}</h2>
            <p className="card-sub">{t("status.sub")}</p>
          </div></div>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr><th>{t("status.kpi")}</th><th className="num">{t("status.current")}</th><th className="num">{t("status.bench")}</th><th>{t("status.status")}</th></tr></thead>
              <tbody>
                {score.map((r) => (
                  <tr key={r.key}>
                    <td data-label={t("status.kpi")}>{t(r.key)}</td>
                    <td className="num" data-label={t("status.current")}>{fmtPct(r.cur, 2)}</td>
                    <td className="num" data-label={t("status.bench")}>{r.bench === null ? t("status.minLine") : fmtPct(r.bench, 2)}</td>
                    <td data-label={t("status.status")}><Chip st={r.st} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

function Card({ label, def, value, delta, foot, chip }: { label: string; def: string; value: string; delta: string; foot: string; chip?: React.ReactNode }) {
  return (
    <article className="stat-card">
      <div className="stat-top"><span className="stat-label" title={def}>{label}</span>{chip}</div>
      <p className="stat-num">{value}</p>
      <p className="stat-delta">{delta}</p>
      <p className="stat-foot">{foot}</p>
    </article>
  );
}
