// The Global report on /sales?view=global when HQ's sheet is connected
// (lib/sales/hq.ts): the country tab of the HQ Global Sales Dashboard is the
// source of truth (Standard v0.4), so this page only reads and shows it.
//
//   - Section 4's metrics for this week, month or the targets' year; Contacted
//     comes from the outreach list in the dashboard.
//   - Section 7's checks, grouped by owner, to fix in the sheet.
//   - Outreach entries that replied but have no row in HQ's tab yet.
//   - The leads, read-only, each linked to its row in the sheet.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt, fmtPct } from "@/lib/format";
import { STATUSES } from "@/lib/sales/deals";
import { krwOf, leadSales, type GlobalRow } from "@/lib/sales/global";
import { PERIODS, listHref, type ListQuery } from "@/lib/sales/list";
import type { SalesCard, Targets } from "@/lib/sales/prefs";
import { CHECKS, type CheckId, type hqChecks, type hqMetrics } from "@/lib/sales/standard";
import type { Outcome } from "@/lib/sales/parse";
import { reloadHq } from "./actions";
import { RateCard } from "./GlobalView";
import { Pager } from "./Pager";
import { statusName, statusOptions } from "./shared";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };
const OPEN = ["contacted", "meeting", "proposal"];

const krw = (n: number, lang: Lang) =>
  new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "KRW", maximumFractionDigits: 1, notation: "compact" }).format(n);
const idr = (n: number, lang: Lang, compact = false) =>
  new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "IDR", maximumFractionDigits: compact ? 1 : 0, ...(compact ? { notation: "compact" } : {}) }).format(n);
/** Standard v0.4: local currency first, ≈ ₩ with it (on its own line, so big numbers fit the card). */
const money = (local: number, won: number, lang: Lang) => ({
  main: local ? idr(local, lang, true) : won ? `≈ ${krw(won, lang)}` : "–",
  won: local && won ? `≈ ${krw(won, lang)}` : null,
});

export type HqData = {
  rows: GlobalRow[]; fetchedAt: string; sheetUrl: string; rowUrl: (row: number) => string;
  metrics: ReturnType<typeof hqMetrics>; checks: ReturnType<typeof hqChecks>;
  missing: { id: string; org: string; picName: string; statusId: string }[];
  contactedTotal: number;
};

export function HqView({ q, hq, rate, editor, today, msg, hidden, targets, t, lang }: {
  q: ListQuery; hq: HqData; rate: { rate: number | null; by: string | null; at: Date | null };
  editor: boolean; today: string; msg: { ok?: string; err?: string }; hidden: SalesCard[]; targets: Targets; t: T; lang: Lang;
}) {
  const on = (c: SalesCard) => !hidden.includes(c);
  const m = hq.metrics;
  const year = q.period === "year";
  const vs = (n: number, target: number, show: (x: number) => string) =>
    year ? t("sales.g.target", { year: targets.year, target: show(target), p: fmtPct(target ? n / target : 0, 0) }) : t(`sales.hq.period.${q.period}` as Key);
  const issues = CHECKS.reduce((a, c) => a + hq.checks.counts[c], 0);

  // the leads table: filtered, sorted and paged here (one country tab is a few hundred rows at most)
  const needle = q.q.toLowerCase();
  const found = hq.rows.filter((r) => (!q.status || r.statusId === q.status) &&
    (!needle || [r.org, r.projectName, r.creatorName, r.clientType].some((v) => v.toLowerCase().includes(needle))));
  const amount = (r: GlobalRow) => krwOf(r, rate.rate) ?? -1;
  found.sort(q.gsort === "followup"
    ? (a, b) => (a.followUpOn ?? "9999").localeCompare(b.followUpOn ?? "9999") || a.org.localeCompare(b.org)
    : (a, b) => amount(b) - amount(a) || a.org.localeCompare(b.org));
  const page = found.slice((q.page - 1) * q.per, q.page * q.per);
  const from = found.length === 0 ? 0 : (q.page - 1) * q.per + 1;
  const to = Math.min(q.page * q.per, found.length);
  const statuses = statusOptions(t).filter((s) => s.id !== "prospect");
  const fetched = new Date(hq.fetchedAt).toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <div className="sales-bar">
        <p className="card-sub sales-source">
          {t("sales.hq.source", { time: fetched })}{" "}
          <a href={hq.sheetUrl} target="_blank" rel="noopener noreferrer">{t("sales.hq.openSheet")}</a>
        </p>
        {editor && <form action={reloadHq}><button className="btn btn-inline">{t("sales.hq.reload")}</button></form>}
      </div>
      {msg.ok === "reloaded" && <p className="ok" role="status">{t("sales.hq.reloaded")}</p>}
      {msg.ok === "rate" && <p className="ok" role="status">{t("sales.g.rateOk")}</p>}
      {msg.err === "rate" && <p className="alert" role="alert">{t("sales.g.rateErr")}</p>}

      <nav className="chip-row" aria-label={t("sales.hq.period")}>
        {PERIODS.map((p) => (
          <Link key={p} className={q.period === p ? "chip st-ok" : "chip-link"} aria-current={q.period === p ? "true" : undefined}
                href={listHref(q, { period: p, page: 1 })}>{t(`sales.hq.period.${p}` as Key)}</Link>
        ))}
      </nav>

      {on("global.targets") && <section className="db-section kpis" aria-label={t("sales.view.global")}>
        <div className="stat-grid">
          <Stat label={t("sales.hq.contacted")} main={fmtInt(year ? hq.contactedTotal : m.contacted)} foot={vs(year ? hq.contactedTotal : m.contacted, targets.contacted, fmtInt)} />
          <Stat label={t("sales.hq.leads")} main={fmtInt(m.leads)} foot={vs(m.leads, targets.leads, fmtInt)} />
          <Stat label={t("sales.hq.converted")} main={fmtInt(m.converted)} foot={vs(m.converted, targets.converted, fmtInt)} />
          <Stat label={t("sales.g.convertedValue")} {...money(m.convertedLocal, m.convertedKrw, lang)} foot={vs(m.convertedKrw, targets.convertedKrw, (x) => krw(x, lang))} />
        </div>
      </section>}

      <section className="db-section db-grid">
        {on("global.pipeline") && <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.hq.pipeline")}</h2>
            <p className="card-sub">{t("sales.hq.pipelineFoot")}</p>
          </div></div>
          {(() => { const v = money(m.pipelineLocal, m.pipelineKrw, lang); return <>
            <p className="stat-num">{v.main}</p>
            {v.won && <p className="stat-won">{v.won}</p>}
          </>; })()}
          <ul className="g-facts">
            <li>{t("sales.hq.leadRate", { p: m.leadRate === null ? "–" : fmtPct(m.leadRate, 1) })}</li>
            <li>{t("sales.hq.conversionRate", { p: m.conversionRate === null ? "–" : fmtPct(m.conversionRate, 1) })}</li>
          </ul>
        </article>}
        <RateCard rate={rate} editor={editor} wide={!on("global.pipeline")} t={t} lang={lang} />
      </section>

      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.hq.checks")}</h2>
            <p className="card-sub">{issues ? t("sales.hq.checksSub", { n: fmtInt(issues) }) : t("sales.hq.checksClean")}</p>
          </div></div>
          <ul className="g-facts">
            {CHECKS.map((c) => (
              <li key={c} className={hq.checks.counts[c] ? "is-warn" : undefined}>{t(`sales.hq.check.${c}` as Key)}: {fmtInt(hq.checks.counts[c])}</li>
            ))}
          </ul>
          {hq.checks.byOwner.map((o) => (
            <details key={o.owner} className="hq-owner">
              <summary>{o.owner || t("sales.hq.noOwner")} · {fmtInt(o.issues.length)}</summary>
              <ul>
                {o.issues.map((i, n) => (
                  <li key={n}>
                    <a href={hq.rowUrl(i.row)} target="_blank" rel="noopener noreferrer">{i.org || `#${i.row}`}</a>{" "}
                    <span className="muted">{t("sales.hq.row", { n: i.row })}</span> · {t(`sales.hq.fix.${i.check satisfies CheckId}` as Key)}
                    {i.detail && <> <code>{i.detail}</code></>}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </article>
      </section>

      {editor && hq.missing.length > 0 && <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.hq.missing", { n: fmtInt(hq.missing.length) })}</h2>
            <p className="card-sub">{t("sales.hq.missingSub")}</p>
          </div></div>
          <ul className="hq-missing">
            {hq.missing.map((p) => (
              <li key={p.id}><Link href={`/sales/${p.id}`}>{p.org}</Link> <span className="muted">· {statusName(t, p.statusId)}{p.picName && ` · ${p.picName}`}</span></li>
            ))}
          </ul>
        </article>
      </section>}

      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.g.deals")}</h2>
            <p className="card-sub">{t("sales.hq.dealsSub")}</p>
          </div></div>

          <form className="sales-search" role="search" method="get">
            <input type="hidden" name="view" value="global" />
            {q.period !== "year" && <input type="hidden" name="period" value={q.period} />}
            <label className="field sales-q">
              <span className="filter-label">{t("sales.search.label")}</span>
              <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t("sales.hq.searchHint")} />
            </label>
            <label className="field">
              <span className="filter-label">{t("sales.col.status")}</span>
              <span className="select-wrap">
                <select name="status" defaultValue={q.status}>
                  <option value="">{t("sales.search.allStatus")}</option>
                  {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </span>
            </label>
            <label className="field">
              <span className="filter-label">{t("sales.search.sort")}</span>
              <span className="select-wrap">
                <select name="gsort" defaultValue={q.gsort}>
                  <option value="budget">{t("sales.g.sort.budget")}</option>
                  <option value="followup">{t("sales.g.sort.followup")}</option>
                </select>
              </span>
            </label>
            {q.per !== 10 && <input type="hidden" name="per" value={q.per} />}
            <button className="btn btn-inline">{t("sales.search.go")}</button>
            {(q.q || q.status) && <Link className="chip-link" href={listHref(q, { q: "", status: "", page: 1 })}>{t("sales.search.reset")}</Link>}
          </form>

          <p className="card-sub sales-count">
            {found.length === 0 ? t(q.q || q.status ? "sales.noResults" : "sales.hq.empty")
              : t("sales.results", { from: fmtInt(from), to: fmtInt(to), total: fmtInt(found.length) })}
          </p>

          {page.length > 0 && (
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th>{t("sales.col.org")}</th><th>{t("sales.g.col.project")}</th><th>{t("sales.col.status")}</th>
                  <th className="num">{t("sales.hq.col.budget")}</th><th className="num">{t("sales.g.col.winRate")}</th>
                  <th className="num">{t("sales.g.col.leadSales")}</th><th>{t("sales.g.col.followUp")}</th>
                  <th>{t("sales.g.col.creator")}</th><th>{t("sales.g.col.slack")}</th>
                </tr></thead>
                <tbody>
                  {page.map((r) => {
                    const k = krwOf(r, rate.rate);
                    const ls = leadSales(k, r.winRate);
                    const outcome = STATUSES.find((s) => s.id === r.statusId)?.outcome ?? "open";
                    const late = !!r.followUpOn && r.followUpOn < today && OPEN.includes(r.statusId);
                    return (
                      <tr key={r.row}>
                        <td className="sales-org" data-label={t("sales.col.org")}>
                          <a href={hq.rowUrl(r.row)} target="_blank" rel="noopener noreferrer">{r.org}</a>
                          {r.clientType && <span className="sales-fill">{r.clientType}</span>}
                        </td>
                        <td data-label={t("sales.g.col.project")}>{r.projectName || "–"}</td>
                        <td data-label={t("sales.col.status")}><span className={CHIP[outcome]}>{statusName(t, r.statusId)}</span></td>
                        <td className="num" data-label={t("sales.hq.col.budget")}>
                          {r.budgetLocal !== null ? idr(r.budgetLocal, lang) : "–"}
                          {k !== null && <span className="sales-fill">≈ {krw(k, lang)}</span>}
                        </td>
                        <td className="num" data-label={t("sales.g.col.winRate")}>{r.winRate !== null ? `${r.winRate}%` : "–"}</td>
                        <td className="num" data-label={t("sales.g.col.leadSales")}>{ls !== null ? krw(ls, lang) : "–"}</td>
                        <td data-label={t("sales.g.col.followUp")}>
                          {r.followUpOn ? <span className={late ? "chip st-bad" : undefined}>{r.followUpOn}{late && ` · ${t("sales.g.late")}`}</span> : "–"}
                        </td>
                        <td data-label={t("sales.g.col.creator")}>{r.creatorName || "–"}</td>
                        <td data-label={t("sales.g.col.slack")}>{r.slackLink ? <a href={r.slackLink} target="_blank" rel="noopener noreferrer">Slack</a> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pager q={q} total={found.length} t={t} />
        </article>
      </section>
    </>
  );
}

function Stat({ label, main, won, foot }: { label: string; main: string; won?: string | null; foot: string }) {
  return (
    <div className="stat-card">
      <div className="stat-top"><span className="stat-label">{label}</span></div>
      <p className="stat-num">{main}</p>
      {won && <p className="stat-won">{won}</p>}
      <p className="stat-foot">{foot}</p>
    </div>
  );
}
