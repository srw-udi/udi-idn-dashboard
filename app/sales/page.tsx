// The Sales tab: the sales team's "IDN-Sales Status" Google Sheet, read from its
// .xlsx download (lib/sales/load.ts). Read-only: the sheet stays where people
// edit. Everyone signed in sees the pipelines; contact details and the data
// checks are for editors and admins (the members list in /admin).
import { Header } from "@/components/Header";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { can } from "@/lib/access";
import { fmtInt } from "@/lib/format";
import { loadSales } from "@/lib/sales/load";
import { PIPELINES, waLink, type Deal, type Issue, type Money, type Outcome, type Pipeline, type PipelineKind } from "@/lib/sales/parse";
import { byCount, summarize } from "@/lib/sales/summary";

export const dynamic = "force-dynamic";

type T = ReturnType<typeof translator>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const kind: PipelineKind = PIPELINES.includes(p as PipelineKind) ? (p as PipelineKind) : "clients";
  const user = await requireRole("view");
  const lang = await getLang();
  const t = translator(lang);
  const editor = can(user.role, "edit");
  const load = await loadSales();

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner">
          {load.state === "unset" ? <p className="card-sub">{t(editor ? "sales.unsetEditor" : "sales.unset")}</p>
            : load.state === "error" ? <p className="alert" role="alert">{t(load.reason === "missing" ? "sales.missing" : "sales.unreadable", { file: load.file })}</p>
            : <>
                <PipelineTabs pipelines={load.data.pipelines} kind={kind} t={t} />
                <p className="card-sub sales-source">
                  {t("sales.source", { file: load.file, time: load.savedAt.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) })}
                  {editor && <> {t("sales.howUpdate", { file: load.file })}</>}
                </p>
                <PipelineView pipeline={load.data.pipelines.find((x) => x.kind === kind)!} editor={editor} t={t} lang={lang} />
                {editor && <Checks issues={load.data.issues} t={t} />}
              </>}
        </div>
      </main>
    </>
  );
}

function PipelineTabs({ pipelines, kind, t }: { pipelines: Pipeline[]; kind: PipelineKind; t: T }) {
  return (
    <nav className="subtabs" aria-label={t("sales.views")}>
      {pipelines.map((x) => (
        <a key={x.kind} href={x.kind === "clients" ? "?" : `?p=${x.kind}`} aria-current={x.kind === kind ? "page" : undefined}>
          {t(`sales.p.${x.kind}` as Key)} <span className="muted">{fmtInt(x.deals.length)}</span>
        </a>
      ))}
    </nav>
  );
}

function money(m: Pick<Money, "currency">, amount: number, lang: Lang) {
  return m.currency
    ? new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: m.currency, maximumFractionDigits: 0 }).format(amount)
    : fmtInt(amount);
}

function PipelineView({ pipeline: pl, editor, t, lang }: { pipeline: Pipeline; editor: boolean; t: T; lang: Lang }) {
  if (!pl.sheet) return <p className="card-sub">{t("sales.noSheet", { name: t(`sales.p.${pl.kind}` as Key) })}</p>;
  const s = summarize(pl.deals);
  const has = (c: string) => (pl.columns as string[]).includes(c);
  const segments = byCount(pl.deals, (d) => d.segment);
  const pics = has("pic") ? byCount(pl.deals, (d) => d.pic?.name ?? "") : [];
  const showContact = editor && ["contact", "email", "wa"].some(has);

  return (
    <>
      <section className="db-section kpis" aria-label={t(`sales.p.${pl.kind}` as Key)}>
        <div className="stat-grid">
          <Stat label={t("sales.k.all")} value={fmtInt(s.totals.all)} foot={t("sales.k.allFoot", { sheet: pl.sheet })} />
          <Stat label={t("sales.k.open")} value={fmtInt(s.totals.open)} foot={t("sales.k.openFoot")} />
          <Stat label={t("sales.k.won")} value={fmtInt(s.totals.won)} />
          {pl.kind === "rfps" && s.money.length > 0
            ? <Stat label={t("sales.k.money")} small value={s.money.filter((m) => m.open).map((m) => money(m, m.open, lang))}
                    foot={t("sales.k.moneyFoot", { won: s.money.filter((m) => m.won).map((m) => money(m, m.won, lang)).join(" · ") || "–" })} />
            : <Stat label={t("sales.k.dropped")} value={fmtInt(s.totals.dropped)} />}
        </div>
      </section>

      <section className="db-section db-grid">
        <article className="db-card col-6">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.byStatus")}</h2>
            <p className="card-sub">{t("sales.byStatusSub")}</p>
          </div></div>
          <CountTable rows={s.statuses.map((x) => ({ label: x.label, count: x.count, chip: CHIP[x.outcome] }))} head={t("sales.col.status")} t={t} />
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
            <p className="card-sub">{t("sales.dealsSub", { n: fmtInt(pl.deals.length) })}{!editor && ["contact", "email", "wa"].some(has) && <> {t("sales.dealsSubContacts")}</>}</p>
          </div></div>
          {pl.deals.length === 0 ? <p className="card-sub">{t("sales.dealsEmpty")}</p> : (
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th className="num">{t("sales.col.row")}</th>
                  <th>{t("sales.col.org")}</th>
                  <th>{t("sales.col.status")}</th>
                  {has("segment") && <th>{t("sales.col.segment")}</th>}
                  {has("pic") && <th>{t("sales.col.pic")}</th>}
                  {showContact && <th>{t("sales.col.contact")}</th>}
                  {has("grant") && <th className="num">{t("sales.col.grant")}</th>}
                  {has("mou") && <th>{t("sales.col.mou")}</th>}
                  {has("leadsOn") && <th>{t("sales.col.leadsOn")}</th>}
                  {has("timeline") && <th>{t("sales.col.timeline")}</th>}
                  {has("nextSteps") && <th>{t("sales.col.nextSteps")}</th>}
                  {has("proposal") && <th>{t("sales.col.proposal")}</th>}
                </tr></thead>
                <tbody>
                  {pl.deals.map((d) => (
                    <tr key={d.row}>
                      <td className="num" data-label={t("sales.col.row")}>{d.row}</td>
                      <td className="sales-org" data-label={t("sales.col.org")}>{d.org}</td>
                      <td data-label={t("sales.col.status")}>{d.status.label ? <span className={CHIP[d.status.outcome]}>{d.status.label}</span> : <span className="muted">–</span>}</td>
                      {has("segment") && <td data-label={t("sales.col.segment")}>{d.segment || "–"}</td>}
                      {has("pic") && <td data-label={t("sales.col.pic")}>{d.pic?.name || "–"}</td>}
                      {showContact && <td data-label={t("sales.col.contact")}><ContactCell d={d} /></td>}
                      {has("grant") && <td className="num" data-label={t("sales.col.grant")}>{d.money ? money(d.money, d.money.amount, lang) : d.fields.grant || "–"}</td>}
                      {has("mou") && <td data-label={t("sales.col.mou")}>{d.fields.mou || "–"}</td>}
                      {has("leadsOn") && <td data-label={t("sales.col.leadsOn")}>{d.fields.leadsOn || "–"}</td>}
                      {has("timeline") && <td data-label={t("sales.col.timeline")}>{d.fields.timeline || "–"}</td>}
                      {has("nextSteps") && <td className="sales-long" data-label={t("sales.col.nextSteps")}>{d.fields.nextSteps || "–"}</td>}
                      {has("proposal") && <td data-label={t("sales.col.proposal")}>{d.links.length ? d.links.map((l) => (
                        <a key={l.url} className="sales-link" href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>{l.text}</a>
                      )) : "–"}</td>}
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

function ContactCell({ d }: { d: Deal }) {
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

function rowList(rows: number[]) {
  return rows.length > 12 ? `${rows.slice(0, 12).join(", ")} … (+${rows.length - 12})` : rows.join(", ");
}

function Checks({ issues, t }: { issues: Issue[]; t: T }) {
  const text = (i: Issue) => t(`issue.${i.kind}` as Key, {
    sheet: i.sheet ?? "",
    rows: rowList(i.rows),
    value: i.kind === "missing_sheet" ? t(`sales.p.${i.value}` as Key)
      : i.kind === "missing_column" ? t(`sales.field.${i.value}` as Key)
      : i.value ?? "",
  });
  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("sales.checks")}</h2>
          <p className="card-sub">{t("sales.checksSub")}</p>
        </div></div>
        {issues.length === 0 ? <p className="empty-ok">{t("sales.checksNone")}</p> : (
          <ul className="insight-list">{issues.map((i, n) => <li key={n}>{text(i)}</li>)}</ul>
        )}
      </article>
    </section>
  );
}
