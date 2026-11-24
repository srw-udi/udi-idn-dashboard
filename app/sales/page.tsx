// The Sales tab: deals in the dashboard database (moved in once from the
// "IDN-Sales Status" sheet in /admin/sales). Everyone signed in sees the
// pipelines; editors and admins also see contacts, add deals, change status
// and edit (lib/access.ts). Deals are archived, not deleted, by editors.
//
// Search, filter and page live in the URL (lib/sales/list.ts): the database
// returns one page of rows, and the cards are counted there (GROUP BY).
import Link from "next/link";
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { SalesStatusSelect } from "@/components/SalesStatusSelect";
import { HBars, WeeklyBars, type Tone } from "@/components/SalesCharts";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { can } from "@/lib/access";
import { fmtInt } from "@/lib/format";
import { PIPELINES, waLink, type Outcome, type Money, type PipelineKind } from "@/lib/sales/parse";
import { PAGE_SIZE, SORTS, listHref, pageItems, parseListQuery, type ListQuery } from "@/lib/sales/list";
import { globalReport, lastApplied, pipelineStats, planList, searchDeals, weekList, type SalesDealView } from "@/lib/sales/store";
import { krwRate } from "@/lib/settings";
import { GlobalView } from "./GlobalView";
import { PlanView } from "./PlanView";
import { WeekView } from "./WeekView";
import { picMembers } from "./shared";
import { completenessTotal } from "@/lib/sales/deals";
import { statusName, statusOptions } from "./shared";

export const dynamic = "force-dynamic";

type T = ReturnType<typeof translator>;
type Stats = Awaited<ReturnType<typeof pipelineStats>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };
const TONE: Record<Outcome, Tone> = { open: "open", won: "won", dropped: "dropped", none: "open" };
const COLUMNS: Record<PipelineKind, string[]> = {
  clients: ["segment", "pic", "leadsOn", "nextSteps", "proposal"],
  partners: ["segment", "pic", "mou", "nextSteps", "proposal"],
  rfps: ["segment", "grant", "timeline", "nextSteps", "proposal"],
};
const TOP = 10;   // rows shown in the segment and PIC counts

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireRole("view");
  if ((await hiddenTabs()).includes("sales")) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  const editor = can(user.role, "edit");
  const parsed = parseListQuery(sp);
  // the plan page is for members; anyone else lands on this week's list
  const q: ListQuery = { ...parsed, ...(editor ? {} : { archived: false, view: parsed.view === "plan" ? "week" : parsed.view }) };
  const canMine = editor;   // PICs are members, so only they have "my leads"
  const mine = canMine && q.mine ? user.email : null;

  let stats: Stats | null = null;
  let list: { deals: SalesDealView[]; total: number } = { deals: [], total: 0 };
  let failed = false;
  let source: Awaited<ReturnType<typeof lastApplied>> = null;
  let global: { report: Awaited<ReturnType<typeof globalReport>>; rate: Awaited<ReturnType<typeof krwRate>> } | null = null;
  let week: Awaited<ReturnType<typeof weekList>> | null = null;
  let plan: { list: Awaited<ReturnType<typeof planList>>; members: Awaited<ReturnType<typeof picMembers>> } | null = null;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });   // YYYY-MM-DD
  if (hasDashboardDb()) {
    try {
      if (q.view === "week") {
        [stats, week] = await Promise.all([pipelineStats(q.pipeline), weekList(today, mine)]);
      } else if (q.view === "plan") {
        const [s0, list0, members] = await Promise.all([pipelineStats(q.pipeline), planList(q, mine, editor), picMembers()]);
        stats = s0;
        plan = { list: list0, members };
      } else if (q.view === "global") {
        const rate = await krwRate();
        const [s0, report] = await Promise.all([pipelineStats(q.pipeline), globalReport(q, editor, rate.rate, today)]);
        stats = s0;
        global = { report, rate };
      } else {
        [stats, list, source] = await Promise.all([pipelineStats(q.pipeline), searchDeals(q, editor), lastApplied()]);
      }
    } catch (e) {
      console.error("sales: load failed", e);
      failed = true;
    }
  }
  const nothingYet = !!stats && Object.keys(stats.perPipeline).length === 0;

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner">
          {!hasDashboardDb() ? <p className="card-sub">{t("sales.noDb")}</p>
            : failed || !stats ? <p className="alert" role="alert">{t("sales.loadError")}</p>
            : <>
                {sp.imported && <p className="ok" role="status">{t("sales.imported")}</p>}
                <nav className="subtabs" aria-label={t("sales.views")}>
                  <a href={listHref(q, { view: "week", q: "", status: "", page: 1 })} aria-current={q.view === "week" ? "page" : undefined}>{t("sales.view.week")}</a>
                  {editor && <a href={listHref(q, { view: "plan", q: "", status: "", page: 1 })} aria-current={q.view === "plan" ? "page" : undefined}>{t("sales.view.plan")}</a>}
                  {PIPELINES.map((k) => (
                    <a key={k} href={listHref(q, { view: "pool", pipeline: k, q: "", status: "", page: 1 })} aria-current={q.view === "pool" && k === q.pipeline ? "page" : undefined}>
                      {t(`sales.p.${k}` as Key)} <span className="muted">{fmtInt(stats!.perPipeline[k] ?? 0)}</span>
                    </a>
                  ))}
                  <a href={listHref(q, { view: "global", q: "", status: "", page: 1, archived: false })} aria-current={q.view === "global" ? "page" : undefined}>
                    {t("sales.view.global")}
                  </a>
                </nav>
                {week ? <WeekView q={q} week={week} today={today} editor={editor} canMine={canMine} t={t} lang={lang} />
                : plan ? <PlanView q={q} plan={plan.list} members={plan.members} today={today} err={typeof sp.err === "string" ? sp.err : undefined} t={t} lang={lang} />
                : global ? <GlobalView q={q} report={global.report} rate={global.rate} editor={editor} today={today}
                    msg={{ ok: typeof sp.ok === "string" ? sp.ok : undefined, err: typeof sp.err === "string" ? sp.err : undefined }} t={t} lang={lang} /> : <>
                <div className="sales-bar">
                  <p className="card-sub">
                    {nothingYet
                      ? t(can(user.role, "admin") ? "sales.emptyAdmin" : "sales.empty0")
                      : source?.appliedAt
                        ? t("sales.sourceDb", { file: source.fileName, time: fmtTime(source.appliedAt, lang) })
                        : t("sales.sourceDbNoImport")}
                    {nothingYet && can(user.role, "admin") && <> <Link href="/admin/sales">{t("sales.importLink")}</Link></>}
                  </p>
                  {editor && (
                    <div className="sales-tools">
                      <Link className="chip-link" href={listHref(q, { archived: !q.archived, page: 1 })}>
                        {t(q.archived ? "sales.hideArchived" : "sales.showArchived")}
                      </Link>
                      <Link className="btn btn-inline" href={`/sales/new?p=${q.pipeline}`}>{t("sales.add")}</Link>
                    </div>
                  )}
                </div>
                <PipelineCards q={q} stats={stats} t={t} lang={lang} />
                <DealsCard q={q} list={list} editor={editor} t={t} lang={lang} />
                </>}
              </>}
        </div>
      </main>
    </>
  );
}

const fmtTime = (d: Date, lang: Lang) => d.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

function money(m: Pick<Money, "currency">, amount: number, lang: Lang) {
  return m.currency
    ? new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: m.currency, maximumFractionDigits: 0 }).format(amount)
    : fmtInt(amount);
}

function PipelineCards({ q, stats, t, lang }: { q: ListQuery; stats: Stats; t: T; lang: Lang }) {
  const s = stats.summary;
  return (
    <>
      <section className="db-section kpis" aria-label={t(`sales.p.${q.pipeline}` as Key)}>
        <div className="stat-grid">
          <Stat label={t("sales.k.all")} value={fmtInt(s.totals.all)} foot={t("sales.k.allFootDb")} />
          <Stat label={t("sales.k.open")} value={fmtInt(s.totals.open)} foot={t("sales.k.openFootDb")} />
          <Stat label={t("sales.k.won")} value={fmtInt(s.totals.won)} />
          {q.pipeline === "rfps" && s.money.length > 0
            ? <Stat label={t("sales.k.money")} small value={s.money.filter((m) => m.open).map((m) => money(m, m.open, lang))}
                    foot={t("sales.k.moneyFoot", { won: s.money.filter((m) => m.won).map((m) => money(m, m.won, lang)).join(" · ") || "–" })} />
            : <Stat label={t("sales.k.dropped")} value={fmtInt(s.totals.dropped)} />}
        </div>
      </section>

      <section className="db-section db-grid">
        <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.byStatus")}</h2>
            <p className="card-sub">{t("sales.byStatusSubDb")}</p>
          </div></div>
          <HBars total={s.totals.all} emptyLabel={t("sales.empty")}
            rows={s.statuses.map((x) => ({ label: statusName(t, x.key), count: x.count, tone: TONE[x.outcome], chip: CHIP[x.outcome], href: listHref(q, { status: x.key as ListQuery["status"], page: 1 }) }))} />
        </article>
        <article className="db-card col-6">
          <div className="card-head"><div><h2 className="card-title">{t("sales.bySegment")}</h2></div></div>
          <Counted rows={stats.segments} total={s.totals.all} t={t} />
          {q.pipeline !== "rfps" && stats.pics.length > 0 && <>
            <h3 className="panel-title sales-sub">{t("sales.byPic")}</h3>
            <Counted rows={stats.pics} total={s.totals.all} t={t} />
          </>}
        </article>
        {stats.weeks.some((w) => w.label) && (
          <article className="db-card col-12">
            <div className="card-head"><div>
              <h2 className="card-title">{t("sales.weekly")}</h2>
              <p className="card-sub">{t("sales.weeklySub")}</p>
            </div></div>
            <WeeklyBars rows={stats.weeks} emptyLabel={t("sales.noWeek")} wonShare={(p) => t("sales.wonShare", { p })}
              legend={{ won: t("sales.k.won"), open: t("sales.k.open"), dropped: t("sales.k.dropped") }} />
          </article>
        )}
      </section>
    </>
  );
}

function DealsCard({ q, list, editor, t, lang }: { q: ListQuery; list: { deals: SalesDealView[]; total: number }; editor: boolean; t: T; lang: Lang }) {
  const cols = COLUMNS[q.pipeline];
  const statuses = statusOptions(t);
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const from = list.total === 0 ? 0 : (q.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(q.page * PAGE_SIZE, list.total);
  const filtered = !!(q.q || q.status);

  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("sales.deals")}</h2>
          <p className="card-sub">{t(editor ? "sales.dealsSubEditor" : "sales.dealsSubViewer")}</p>
        </div></div>

        <form className="sales-search" role="search" method="get">
          {q.pipeline !== "clients" && <input type="hidden" name="p" value={q.pipeline} />}
          {q.archived && <input type="hidden" name="archived" value="1" />}
          <label className="field sales-q">
            <span className="filter-label">{t("sales.search.label")}</span>
            <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t(editor ? "sales.search.hintEditor" : "sales.search.hintViewer")} />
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
              <select name="sort" defaultValue={q.sort}>
                {SORTS.map((s) => <option key={s} value={s}>{t(`sales.sort.${s}` as Key)}</option>)}
              </select>
            </span>
          </label>
          <button className="btn btn-inline">{t("sales.search.go")}</button>
          {filtered && <Link className="chip-link" href={listHref(q, { q: "", status: "", page: 1 })}>{t("sales.search.reset")}</Link>}
        </form>

        <p className="card-sub sales-count" aria-live="polite">
          {list.total === 0
            ? t(filtered ? "sales.noResults" : "sales.dealsEmpty")
            : list.deals.length === 0
              ? <>{t("sales.pageEmpty", { total: fmtInt(list.total) })} <Link href={listHref(q, { page: 1 })}>{t("sales.firstPage")}</Link></>
              : t("sales.results", { from: fmtInt(from), to: fmtInt(to), total: fmtInt(list.total) })}
        </p>

        {list.deals.length > 0 && (
          <div className="table-wrap">
            <table className="db-table sales-table">
              <thead><tr>
                <th>{t("sales.col.org")}</th>
                <th>{t("sales.col.status")}</th>
                {editor && <th>{t("sales.col.contact")}</th>}
                {cols.map((c) => <th key={c} className={c === "grant" ? "num" : undefined}>{t(`sales.col.${c}` as Key)}</th>)}
              </tr></thead>
              <tbody>
                {list.deals.map((d) => (
                  <tr key={d.id} className={d.archived ? "is-archived" : undefined}>
                    <td className="sales-org" data-label={t("sales.col.org")}>
                      {editor ? <Link href={`/sales/${d.id}`}>{d.org}</Link> : d.org}
                      {editor && <span className="sales-fill" title={t("sales.fillTitle")}>{t("sales.fill", { n: d.completeness, total: completenessTotal(d.pipeline) })}</span>}
                      {d.archived && <span className="chip plain sales-arch">{t("sales.archived")}</span>}
                    </td>
                    <td data-label={t("sales.col.status")}>
                      {editor && !d.archived
                        ? <SalesStatusSelect key={d.statusId} id={d.id} value={d.statusId} statuses={statuses} label={t("sales.col.status")} />
                        : <span className={CHIP[d.status.outcome]}>{statusName(t, d.statusId)}</span>}
                    </td>
                    {editor && <td data-label={t("sales.col.contact")}><ContactCell d={d} /></td>}
                    {cols.map((c) => <td key={c} className={c === "nextSteps" ? "sales-long" : c === "grant" ? "num" : undefined} data-label={t(`sales.col.${c}` as Key)}>{cell(d, c, lang)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <nav className="pager" aria-label={t("sales.pages")}>
            {q.page > 1 ? <Link href={listHref(q, { page: q.page - 1 })} rel="prev">‹ {t("sales.prev")}</Link> : <span className="is-off">‹ {t("sales.prev")}</span>}
            {pageItems(q.page, pages).map((p, i) => p === "…"
              ? <span key={`gap${i}`} className="gap">…</span>
              : <Link key={p} href={listHref(q, { page: p })} aria-current={p === q.page ? "page" : undefined}>{p}</Link>)}
            {q.page < pages ? <Link href={listHref(q, { page: q.page + 1 })} rel="next">{t("sales.next")} ›</Link> : <span className="is-off">{t("sales.next")} ›</span>}
          </nav>
        )}
      </article>
    </section>
  );
}

function cell(d: SalesDealView, c: string, lang: Lang): React.ReactNode {
  if (c === "segment") return d.segment || "–";
  if (c === "pic") return d.pic?.name || "–";
  if (c === "grant") return d.money ? money(d.money, d.money.amount, lang) : d.fields.grant || "–";
  if (c === "proposal") return d.links.length
    ? d.links.map((l) => <a key={l.url} className="sales-link" href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>{l.text}</a>)
    : "–";
  return d.fields[c as keyof typeof d.fields] || "–";
}

function Stat({ label, value, foot, small }: { label: string; value: string | string[]; foot?: string; small?: boolean }) {
  const lines = typeof value === "string" ? [value] : value.length ? value : ["–"];
  return (
    <div className="stat-card">
      <div className="stat-top"><span className="stat-label">{label}</span></div>
      {lines.map((v) => <p key={v} className={small ? "stat-num sales-money" : "stat-num"}>{v}</p>)}
      {foot && <p className="stat-foot">{foot}</p>}
    </div>
  );
}

function Counted({ rows, total, t }: { rows: { label: string; count: number }[]; total: number; t: T }) {
  if (rows.length === 0) return <p className="card-sub">{t("sales.dealsEmpty")}</p>;
  const rest = rows.slice(TOP);
  return <HBars total={total} emptyLabel={t("sales.empty")} rows={rows.slice(0, TOP).map((r) => ({ ...r, tone: "series" as const }))}
    more={{ label: t("sales.more", { n: fmtInt(rest.length) }), count: rest.reduce((a, r) => a + r.count, 0) }} />;
}

/** Name, then the role on its own line, then e-mail and WhatsApp. */
function ContactCell({ d }: { d: SalesDealView }) {
  const { name, role, email, wa } = d.contact;
  const wl = wa ? waLink(wa) : null;
  if (!name && !role && !email && !wa) return <>–</>;
  return (
    <span className="sales-contact">
      {name && <span className="sales-contact-name">{name}</span>}
      {role && <span className="muted">{role}</span>}
      {email && <a href={`mailto:${email}`}>{email}</a>}
      {wa && (wl ? <a href={wl} target="_blank" rel="noopener noreferrer">{wa}</a> : <span>{wa}</span>)}
    </span>
  );
}
