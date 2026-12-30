// The Global report on /sales?view=global: every deal that reached 00_MQL, in
// HQ's terms (Global Sales Dashboard). HQ's 2026 targets, the pipeline weighted
// by win rate, follow-ups due, the rupiah → KRW rate (members set it), the
// counts per status and one page of deals. The .xlsx in HQ's columns is at
// /sales/export (editors and admins).
import Link from "next/link";
import { HBars, type Tone } from "@/components/SalesCharts";
import { SalesStatusSelect } from "@/components/SalesStatusSelect";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt, fmtPct } from "@/lib/format";
import { STATUSES } from "@/lib/sales/deals";
import { krwOf, leadSales } from "@/lib/sales/global";
import type { SalesCard, Targets } from "@/lib/sales/prefs";
import { listHref, type ListQuery } from "@/lib/sales/list";
import type { Outcome } from "@/lib/sales/parse";
import type { globalReport } from "@/lib/sales/store";
import { idrOf, type RpRate } from "@/lib/sales/rupiah";
import { fmtIdr } from "@/lib/format";
import { RateLine, Rp } from "./HomeParts";
import { setKrwRate } from "./actions";
import { Cols, Hero } from "@/components/Hero";
import { Pager } from "./Pager";
import { statusName, statusOptions } from "./shared";

type T = ReturnType<typeof translator>;
type Report = Awaited<ReturnType<typeof globalReport>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };
const TONE: Record<Outcome, Tone> = { open: "open", won: "won", dropped: "dropped", none: "open" };

const krw = (n: number, lang: Lang, compact = false) =>
  new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "KRW", maximumFractionDigits: compact ? 1 : 0, ...(compact ? { notation: "compact" } : {}) }).format(n);
const idr = (n: number, lang: Lang) => new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function GlobalView({ q, report, rate, fx, editor, today, msg, hidden, targets, title, sub, note, t, lang }: {
  title: string; sub: React.ReactNode; note: React.ReactNode;
  q: ListQuery; report: Report; fx: RpRate; rate: { rate: number | null; by: string | null; at: Date | null };
  editor: boolean; today: string; msg: { ok?: string; err?: string }; hidden: SalesCard[]; targets: Targets; t: T; lang: Lang;
}) {
  const on = (c: SalesCard) => !hidden.includes(c);   // members hide cards in /sales/settings
  const m = report.metrics;
  const T = targets;   // set by members in /sales/settings; HQ's draft until then
  const vs = (n: number, target: number, show: (x: number) => string) =>
    t("sales.g.target", { year: T.year, target: show(target), p: fmtPct(target ? n / target : 0, 0) });
  const share = (n: number, target: number) => (target ? n / target : 0);
  const statuses = statusOptions(t);
  const from = report.total === 0 ? 0 : (q.page - 1) * q.per + 1;
  const to = Math.min(q.page * q.per, report.total);
  const inReport = report.byStatus.reduce((a, s) => a + s.n, 0);
  const rows = STATUSES.flatMap((s) => {
    const n = report.byStatus.find((x) => x.statusId === s.id)?.n ?? 0;
    return n && s.id !== "prospect" ? [{ label: statusName(t, s.id), count: n, tone: TONE[s.outcome], chip: CHIP[s.outcome], href: listHref(q, { status: s.id, page: 1 }) }] : [];
  });

  return (
    <>
      <Hero title={title} note={note} sub={<><p className="mast-lead">{t("sales.g.intro")}</p>{sub}</>}
        // A file download from a route handler, not a page: a plain link with download, no prefetch.
        tools={editor && <a className="btn btn-inline" href="/sales/export" download>{t("sales.g.export")}</a>}>
        {on("global.targets") && <Cols kind="targets" label={t("sales.view.global")} items={[
          { id: "contacted", label: t("sales.g.contacted"), value: fmtInt(m.counts.contacted), foot: vs(m.counts.contacted, T.contacted, fmtInt), fill: share(m.counts.contacted, T.contacted) },
          { id: "leads", label: t("sales.g.leads"), value: fmtInt(m.counts.leads), foot: vs(m.counts.leads, T.leads, fmtInt), fill: share(m.counts.leads, T.leads) },
          { id: "converted", label: t("sales.g.converted"), value: fmtInt(m.counts.converted), foot: vs(m.counts.converted, T.converted, fmtInt), fill: share(m.counts.converted, T.converted) },
          { id: "value", label: t("sales.g.convertedValue"), value: rate.rate || m.convertedKrw ? krw(m.convertedKrw, lang, true) : "–", foot: [m.convertedKrw ? `≈ ${fmtIdr(m.convertedKrw / fx.rate, lang)}` : "", vs(m.convertedKrw, T.convertedKrw, (x) => krw(x, lang, true))].filter(Boolean).join(", "), fill: share(m.convertedKrw, T.convertedKrw) },
        ]} />}
      </Hero>
      {msg.ok === "rate" && <p className="ok" role="status">{t("sales.g.rateOk")}</p>}
      {msg.err === "rate" && <p className="alert" role="alert">{t("sales.g.rateErr")}</p>}

      <section className="db-section db-grid">
        {on("global.pipeline") && <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.g.pipeline")}</h2>
            <p className="card-sub">{t("sales.g.pipelineFoot")}</p>
          </div></div>
          <p className="stat-num">{rate.rate || m.pipelineKrw ? krw(m.pipelineKrw, lang, true) : "–"}{m.pipelineKrw > 0 && <Rp n={m.pipelineKrw / fx.rate} lang={lang} />}</p>
          <p className="card-sub"><RateLine fx={fx} t={t} lang={lang} /></p>
          <ul className="g-facts">
            <li className={m.overdue ? "is-bad" : undefined}>{t("sales.g.overdue", { n: fmtInt(m.overdue) })}</li>
            <li className={m.missingBudget ? "is-warn" : undefined}>{t("sales.g.missingBudget", { n: fmtInt(m.missingBudget), total: fmtInt(inReport) })}</li>
          </ul>
        </article>}
        <RateCard rate={rate} editor={editor} wide={!on("global.pipeline")} t={t} lang={lang} />

        {on("global.status") && <article className="db-card col-12">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.g.byStatus")}</h2>
            <p className="card-sub">{t("sales.byStatusSubDb")}</p>
          </div></div>
          {rows.length ? <HBars rows={rows} total={inReport} emptyLabel={t("sales.empty")} /> : <p className="card-sub">{t("sales.g.empty")}</p>}
        </article>}
      </section>

      <section className="db-section">
        <article className="db-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">{t("sales.g.deals")}</h2>
              <p className="card-sub">{t("sales.g.dealsSub")}</p>
            </div>
          </div>

          <form className="sales-search" role="search" method="get">
            <input type="hidden" name="view" value="global" />
            <label className="field sales-q">
              <span className="filter-label">{t("sales.search.label")}</span>
              <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t("sales.g.searchHint")} />
            </label>
            <label className="field">
              <span className="filter-label">{t("sales.col.status")}</span>
              <span className="select-wrap">
                <select name="status" defaultValue={q.status}>
                  <option value="">{t("sales.search.allStatus")}</option>
                  {statuses.filter((s) => s.id !== "prospect").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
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
            {report.total === 0 ? t(q.q || q.status ? "sales.noResults" : "sales.g.empty")
              : t("sales.results", { from: fmtInt(from), to: fmtInt(to), total: fmtInt(report.total) })}
          </p>

          {report.deals.length > 0 && (
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th>{t("sales.col.org")}</th><th>{t("sales.g.col.project")}</th><th>{t("sales.col.status")}</th>
                  <th className="num">{t("sales.g.col.budget")}</th><th className="num">{t("sales.g.col.winRate")}</th>
                  <th className="num">{t("sales.g.col.leadSales")}</th><th>{t("sales.g.col.followUp")}</th>
                  <th>{t("sales.g.col.creator")}</th><th>{t("sales.g.col.slack")}</th>
                </tr></thead>
                <tbody>
                  {report.deals.map((d) => {
                    const g = d.global;
                    const k = krwOf({ ...g, krwRate: d.krwRate }, rate.rate);
                    const ls = leadSales(k, g.winRate);
                    const late = !!g.followUpOn && g.followUpOn < today && ["contacted", "meeting", "proposal"].includes(d.statusId);
                    return (
                      <tr key={d.id}>
                        <td className="sales-org" data-label={t("sales.col.org")}>
                          {editor ? <Link href={`/sales/${d.id}`}>{d.org}</Link> : d.org}
                          <span className="sales-fill">{t(`sales.p.${d.pipeline}` as Key)}</span>
                        </td>
                        <td data-label={t("sales.g.col.project")}>{g.projectName || "–"}</td>
                        <td data-label={t("sales.col.status")}>
                          {editor
                            ? <SalesStatusSelect key={d.statusId} id={d.id} value={d.statusId} statuses={statuses} label={t("sales.col.status")} />
                            : <span className={CHIP[d.status.outcome]}>{statusName(t, d.statusId)}</span>}
                        </td>
                        <td className="num" data-label={t("sales.g.col.budget")}>
                          {k !== null ? krw(k, lang) : "–"}
                          {g.budgetLocal !== null ? <span className="sales-fill">{idr(g.budgetLocal, lang)}</span> : k !== null && <span className="sales-fill">≈ {fmtIdr(idrOf({ krw: k, local: null }, fx.rate)!, lang)}</span>}
                        </td>
                        <td className="num" data-label={t("sales.g.col.winRate")}>{g.winRate !== null ? `${g.winRate}%` : "–"}</td>
                        <td className="num" data-label={t("sales.g.col.leadSales")}>{ls !== null ? krw(ls, lang) : "–"}
                          {ls !== null && <span className="sales-fill">{g.budgetLocal === null && "≈ "}{fmtIdr(leadSales(idrOf({ krw: k, local: g.budgetLocal }, fx.rate), g.winRate)!, lang)}</span>}</td>
                        <td data-label={t("sales.g.col.followUp")}>
                          {g.followUpOn ? <span className={late ? "chip st-bad" : undefined}>{g.followUpOn}{late && ` · ${t("sales.g.late")}`}</span> : "–"}
                        </td>
                        <td data-label={t("sales.g.col.creator")}>{g.creatorName || d.pic?.name || "–"}</td>
                        <td data-label={t("sales.g.col.slack")}>{g.slackLink ? <a href={g.slackLink} target="_blank" rel="noopener noreferrer">Slack</a> : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pager q={q} total={report.total} t={t} />
        </article>
      </section>
    </>
  );
}

/** The rupiah → KRW rate: any member sets it (Standard v0.4: "IDR at the HQ rate"). */
export function RateCard({ rate, editor, wide, t, lang }: {
  rate: { rate: number | null; by: string | null; at: Date | null }; editor: boolean; wide: boolean; t: T; lang: Lang;
}) {
  return (
    <article className={`db-card ${wide ? "col-12" : "col-6"}`}>
      <div className="card-head"><div>
        <h2 className="card-title">{t("sales.g.rate")}</h2>
        <p className="card-sub">
          {rate.rate
            ? t("sales.g.rateBy", { rate: String(rate.rate), by: rate.by ?? "", time: rate.at ? rate.at.toLocaleDateString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium" }) : "" })
            : t("sales.g.rateNone")}
        </p>
      </div></div>
      {editor && (
        <form action={setKrwRate} className="rate-form">
          <label className="field">
            <span className="filter-label">{t("sales.g.rateLabel")}</span>
            <input name="rate" inputMode="decimal" defaultValue={rate.rate ?? ""} placeholder="0.079" required />
          </label>
          <button className="btn btn-inline">{t("sales.g.rateSave")}</button>
        </form>
      )}
    </article>
  );
}
