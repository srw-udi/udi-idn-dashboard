// The Action AI learner KPIs, matched to Data Labs and the Slack status post.
import { Header } from "@/components/Header";
import { getLang, translator, type Key } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { latestRun, type Run } from "@/lib/kpi/run";
import { LEGACY } from "@/lib/kpi/legacy";
import { BENCHMARKS, STAGES, alertTotals, combine, kpis, learningGain, rankIssues, status, type Status } from "@/lib/kpi/combine";
import { fmtInt, fmtPct, utcToKst } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300;   // the first view after a Slack run computes the quality chain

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

function Figures({ run, t }: { run: Run; t: ReturnType<typeof translator> }) {
  const { snapshot: s, quality: q } = run;
  const c = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  const k = kpis(c);
  const k3 = learningGain({ launchpad: q.launchpad.paired, sumPre: q.sumPre, sumPost: q.sumPost }, LEGACY.prePost);
  const alert = alertTotals(s, LEGACY.alert.certificateOverlap);
  const issues = rankIssues(c);
  const kstDate = (iso: string) => utcToKst(iso.replace("T", " ").replace("Z", ""));

  const statusRows: { key: Key; cur: number | null; bench: number | null; st: Status }[] = [
    { key: "k.g1", cur: k.startRate, bench: BENCHMARKS.g1, st: status(k.startRate, BENCHMARKS.g1, "goal") },
    { key: "k.g2", cur: k.measurementRate, bench: BENCHMARKS.g2, st: status(k.measurementRate, BENCHMARKS.g2, "goal") },
    { key: "k.k1", cur: k.session1Completion, bench: BENCHMARKS.k1, st: status(k.session1Completion, BENCHMARKS.k1, "goal") },
    { key: "k.k3", cur: k3, bench: BENCHMARKS.k3, st: status(k3, BENCHMARKS.k3, "goal") },
    { key: "k.k4", cur: k.workingLinkRate, bench: null, st: status(k.workingLinkRate, null, "none") },
  ];

  return (
    <>
      <section className="hero">
        <p className="scope">{t("app.scope")}</p>
        <h2 className="verdict">{t("kpi.asOf", { kst: utcToKst(s.t) })}</h2>
        <p className="lead">{t(run.source === "live" ? "kpi.sourceLive" : "kpi.sourceDatalabs")}</p>
      </section>

      <section className="db-section" aria-label={t("kpi.headline")}>
        <div className="stat-grid">
          <Stat label={t("kpi.signups")} value={fmtInt(c.signups.total)} />
          <Stat label={t("kpi.starters")} value={fmtInt(c.starters.total)} note={t("kpi.startRate", { p: fmtPct(k.startRate) })} def={t("kpi.def.starters")} />
          <Stat label={t("kpi.completers")} value={fmtInt(c.completers.total)}
                note={t("kpi.completionRate", { p: fmtPct(k.completionRate), q: fmtPct(k.completionOfStarters) })} def={t("kpi.def.completers")} />
          <Stat label={t("kpi.finishers")} value={fmtInt(c.finishers.total)} note={t("kpi.finishersNote")} />
        </div>
      </section>

      <section className="db-section db-grid">
        <article className="db-card col-7">
          <h2 className="card-title">{t("issues.title")}</h2>
          <p className="card-sub">{t("issues.sub")}</p>
          {issues.ranked.length === 0 ? <p>{t("issues.none")}</p> : (
            <ol className="issues">
              {issues.ranked.map((i, n) => (
                <li key={i.id} className={n < 2 ? "is-top" : undefined}>
                  {n < 2 && <span className="tag">{t(n === 0 ? "issues.urgent" : "issues.next")}</span>}
                  <b>{t(`issues.${i.id}` as Key)}</b>
                  <span className="issue-num">{t("issues.people", { n: fmtInt(i.n) })}</span>
                  <span className="muted">{t("issues.rate", { p: fmtPct(i.rate), base: fmtInt(i.base) })} · {t("issues.share", { p: fmtPct(i.share) })}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="card-note">{t("issues.cert", { n: fmtInt(issues.cert.n), p: fmtPct(issues.cert.rate) })}</p>
        </article>

        <article className="db-card col-5">
          <h2 className="card-title">{t("alert.title")}</h2>
          <p className="card-sub">{t("alert.sub")}</p>
          <table className="pf-table">
            <thead><tr><th></th><th className="num">{t("funnel.launchpad")}</th><th className="num">Track 1</th><th className="num">{t("funnel.total")}</th></tr></thead>
            <tbody>
              <tr><th>{t("alert.participants")}</th><td className="num">{fmtInt(s.lpParticipants)}</td><td className="num">{fmtInt(s.track1Participants)}</td><td className="num"><b>{fmtInt(alert.participants)}</b></td></tr>
              <tr><th>{t("alert.graduates")}</th><td className="num">{fmtInt(s.lpGraduates)}</td><td className="num">{fmtInt(s.track1Graduates)}</td><td className="num"><b>{fmtInt(alert.graduates)}</b></td></tr>
              <tr><th>{t("alert.certificates")}</th><td className="num">{fmtInt(s.lpCertificates)}</td><td className="num">{fmtInt(s.track1Certificates)}</td><td className="num"><b>{fmtInt(alert.certificates)}</b></td></tr>
            </tbody>
          </table>
        </article>
      </section>

      <section className="db-section">
        <article className="db-card">
          <h2 className="card-title">{t("funnel.title")}</h2>
          <p className="card-sub">{t("funnel.sub")}</p>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr>
                <th>{t("funnel.stage")}</th><th className="num">{t("funnel.launchpad")}</th><th className="num">{t("funnel.legacy")}</th>
                <th className="num">{t("funnel.adjustment")}</th><th className="num">{t("funnel.total")}</th><th className="num">{t("funnel.share")}</th>
              </tr></thead>
              <tbody>
                {STAGES.map((st) => (
                  <tr key={st}>
                    <td data-label={t("funnel.stage")}>{t(`stage.${st}` as Key)}{st === "validCompleters" && " *"}</td>
                    <td className="num" data-label={t("funnel.launchpad")}>{fmtInt(c[st].launchpad)}</td>
                    <td className="num" data-label={t("funnel.legacy")}>{fmtInt(c[st].legacy)}</td>
                    <td className="num" data-label={t("funnel.adjustment")}>{c[st].adjustment > 0 ? "+" : ""}{fmtInt(c[st].adjustment)}</td>
                    <td className="num" data-label={t("funnel.total")}><b>{fmtInt(c[st].total)}</b></td>
                    <td className="num" data-label={t("funnel.share")}>{fmtPct(c[st].total !== null && c.signups.total ? c[st].total! / c.signups.total : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="card-note">* {t("funnel.validNote", { date: kstDate(LEGACY.launchpadValidCompleters.asOf) })}</p>
          <p className="card-note">{t("funnel.legacyNote", { date: kstDate(LEGACY.asOf) })}</p>
        </article>
      </section>

      <section className="db-section">
        <article className="db-card">
          <h2 className="card-title">{t("status.title")}</h2>
          <p className="card-sub">{t("status.sub")}</p>
          <div className="table-wrap">
            <table className="db-table">
              <thead><tr><th>{t("status.kpi")}</th><th className="num">{t("status.current")}</th><th className="num">{t("status.bench")}</th><th>{t("status.status")}</th></tr></thead>
              <tbody>
                {statusRows.map((r) => (
                  <tr key={r.key}>
                    <td data-label={t("status.kpi")}>{t(r.key)}</td>
                    <td className="num" data-label={t("status.current")}>{fmtPct(r.cur, 2)}</td>
                    <td className="num" data-label={t("status.bench")}>{r.bench === null ? t("status.minLine") : fmtPct(r.bench, 2)}</td>
                    <td data-label={t("status.status")}><span className={`pill st-${r.st}`}>{t(`st.${r.st}` as Key)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <footer className="foot">
        <p>{t("foot.source", { at: utcToKst(run.computedAt.replace("T", " ").slice(0, 19)) + " KST" })}</p>
      </footer>
    </>
  );
}

function Stat({ label, value, note, def }: { label: string; value: string; note?: string; def?: string }) {
  return (
    <div className="stat-card">
      <span className="stat-label" title={def}>{label}</span>
      <p className="stat-num">{value}</p>
      {note && <p className="stat-delta">{note}</p>}
      {def && <p className="stat-def">{def}</p>}
    </div>
  );
}
