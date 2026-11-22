// The Sales tab: deals in the dashboard database (moved in once from the
// "IDN-Sales Status" sheet in /admin/sales). Everyone signed in sees the
// pipelines; editors and admins also see contacts, add deals, change status
// and edit (lib/access.ts). Deals are archived, not deleted, by editors.
import Link from "next/link";
import { Header } from "@/components/Header";
import { SalesStatusSelect } from "@/components/SalesStatusSelect";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { can } from "@/lib/access";
import { fmtInt } from "@/lib/format";
import { PIPELINES, waLink, type Outcome, type Money, type PipelineKind } from "@/lib/sales/parse";
import { byCount, summarize } from "@/lib/sales/summary";
import { listDeals, lastApplied, type SalesDealView } from "@/lib/sales/store";
import { statusName, statusOptions } from "./shared";

export const dynamic = "force-dynamic";

type T = ReturnType<typeof translator>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };
const COLUMNS: Record<PipelineKind, string[]> = {
  clients: ["segment", "pic", "leadsOn", "nextSteps", "proposal"],
  partners: ["segment", "pic", "mou", "nextSteps", "proposal"],
  rfps: ["segment", "grant", "timeline", "nextSteps", "proposal"],
};

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ p?: string; archived?: string; imported?: string }> }) {
  const { p, archived, imported } = await searchParams;
  const kind: PipelineKind = PIPELINES.includes(p as PipelineKind) ? (p as PipelineKind) : "clients";
  const user = await requireRole("view");
  const lang = await getLang();
  const t = translator(lang);
  const editor = can(user.role, "edit");
  const showArchived = editor && archived === "1";

  let deals: SalesDealView[] = [];
  let failed = false;
  let source: Awaited<ReturnType<typeof lastApplied>> = null;
  if (hasDashboardDb()) {
    try {
      [deals, source] = await Promise.all([listDeals({ archived: showArchived }), lastApplied()]);
    } catch (e) {
      console.error("sales: load failed", e);
      failed = true;
    }
  }
  const byPipeline = (k: PipelineKind) => deals.filter((d) => d.pipeline === k);

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner">
          {!hasDashboardDb() ? <p className="card-sub">{t("sales.noDb")}</p>
            : failed ? <p className="alert" role="alert">{t("sales.loadError")}</p>
            : <>
                {imported && <p className="ok" role="status">{t("sales.imported")}</p>}
                <nav className="subtabs" aria-label={t("sales.views")}>
                  {PIPELINES.map((k) => (
                    <a key={k} href={`?${new URLSearchParams({ ...(k === "clients" ? {} : { p: k }), ...(showArchived ? { archived: "1" } : {}) })}`} aria-current={k === kind ? "page" : undefined}>
                      {t(`sales.p.${k}` as Key)} <span className="muted">{fmtInt(byPipeline(k).filter((d) => !d.archived).length)}</span>
                    </a>
                  ))}
                </nav>
                <div className="sales-bar">
                  <p className="card-sub">
                    {deals.length === 0 && !showArchived
                      ? t(can(user.role, "admin") ? "sales.emptyAdmin" : "sales.empty0")
                      : source?.appliedAt
                        ? t("sales.sourceDb", { file: source.fileName, time: fmtTime(source.appliedAt, lang) })
                        : t("sales.sourceDbNoImport")}
                    {deals.length === 0 && can(user.role, "admin") && <> <Link href="/admin/sales">{t("sales.importLink")}</Link></>}
                  </p>
                  {editor && (
                    <div className="sales-tools">
                      <Link className="chip-link" href={showArchived ? `?${kind === "clients" ? "" : `p=${kind}`}` : `?${new URLSearchParams({ ...(kind === "clients" ? {} : { p: kind }), archived: "1" })}`}>
                        {t(showArchived ? "sales.hideArchived" : "sales.showArchived")}
                      </Link>
                      <Link className="btn btn-inline" href={`/sales/new?p=${kind}`}>{t("sales.add")}</Link>
                    </div>
                  )}
                </div>
                <PipelineView kind={kind} deals={byPipeline(kind)} editor={editor} t={t} lang={lang} />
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

function PipelineView({ kind, deals, editor, t, lang }: { kind: PipelineKind; deals: SalesDealView[]; editor: boolean; t: T; lang: Lang }) {
  const live = deals.filter((d) => !d.archived);
  const s = summarize(live);
  const cols = COLUMNS[kind];
  const segments = byCount(live, (d) => d.segment);
  const pics = kind === "rfps" ? [] : byCount(live, (d) => d.pic?.name ?? "");
  const statuses = statusOptions(t);

  return (
    <>
      <section className="db-section kpis" aria-label={t(`sales.p.${kind}` as Key)}>
        <div className="stat-grid">
          <Stat label={t("sales.k.all")} value={fmtInt(s.totals.all)} foot={t("sales.k.allFootDb")} />
          <Stat label={t("sales.k.open")} value={fmtInt(s.totals.open)} foot={t("sales.k.openFootDb")} />
          <Stat label={t("sales.k.won")} value={fmtInt(s.totals.won)} />
          {kind === "rfps" && s.money.length > 0
            ? <Stat label={t("sales.k.money")} small value={s.money.filter((m) => m.open).map((m) => money(m, m.open, lang))}
                    foot={t("sales.k.moneyFoot", { won: s.money.filter((m) => m.won).map((m) => money(m, m.won, lang)).join(" · ") || "–" })} />
            : <Stat label={t("sales.k.dropped")} value={fmtInt(s.totals.dropped)} />}
        </div>
      </section>

      <section className="db-section db-grid">
        <article className="db-card col-6">
          <div className="card-head"><div><h2 className="card-title">{t("sales.byStatus")}</h2></div></div>
          <CountTable rows={s.statuses.map((x) => ({ label: statusName(t, x.key), count: x.count, chip: CHIP[x.outcome] }))} head={t("sales.col.status")} t={t} />
        </article>
        <article className="db-card col-6">
          <div className="card-head"><div><h2 className="card-title">{t("sales.bySegment")}</h2></div></div>
          <CountTable rows={segments} head={t("sales.col.segment")} t={t} />
          {pics.length > 0 && <>
            <h3 className="panel-title sales-sub">{t("sales.byPic")}</h3>
            <CountTable rows={pics} head={t("sales.col.pic")} t={t} />
          </>}
        </article>
      </section>

      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.deals")}</h2>
            <p className="card-sub">{t("sales.dealsSubDb", { n: fmtInt(deals.length) })}{!editor && <> {t("sales.dealsSubContacts")}</>}</p>
          </div></div>
          {deals.length === 0 ? <p className="card-sub">{t("sales.dealsEmpty")}</p> : (
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th>{t("sales.col.org")}</th>
                  <th>{t("sales.col.status")}</th>
                  {editor && <th>{t("sales.col.contact")}</th>}
                  {cols.map((c) => <th key={c} className={c === "grant" ? "num" : undefined}>{t(`sales.col.${c}` as Key)}</th>)}
                </tr></thead>
                <tbody>
                  {deals.map((d) => (
                    <tr key={d.id} className={d.archived ? "is-archived" : undefined}>
                      <td className="sales-org" data-label={t("sales.col.org")}>
                        {editor ? <Link href={`/sales/${d.id}`}>{d.org}</Link> : d.org}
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
        </article>
      </section>
    </>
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

function CountTable({ rows, head, t }: { rows: { label: string; count: number; chip?: string }[]; head: string; t: T }) {
  if (rows.length === 0) return <p className="card-sub">{t("sales.dealsEmpty")}</p>;
  return (
    <table className="db-table">
      <thead><tr><th>{head}</th><th className="num">{t("sales.col.count")}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <td data-label={head}>{r.chip && r.label ? <span className={r.chip}>{r.label}</span> : r.label || <span className="muted">{t("sales.empty")}</span>}</td>
            <td className="num" data-label={t("sales.col.count")}>{fmtInt(r.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ContactCell({ d }: { d: SalesDealView }) {
  const { name, role, email, wa } = d.contact;
  const wl = wa ? waLink(wa) : null;
  if (!name && !email && !wa) return <>–</>;
  return (
    <span className="sales-contact">
      {name && <span>{name}{role && <span className="muted"> · {role}</span>}</span>}
      {email && <a href={`mailto:${email}`}>{email}</a>}
      {wa && (wl ? <a href={wl} target="_blank" rel="noopener noreferrer">{wa}</a> : <span>{wa}</span>)}
    </span>
  );
}
