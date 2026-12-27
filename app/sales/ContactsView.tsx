// /sales?view=contacts — the contact directory (members only): people, apart
// from the leads, with an owner and the next follow-up; what is due comes first.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { waLink } from "@/lib/sales/parse";
import { CONTACT_KINDS } from "@/lib/sales/contacts";
import type { contactList } from "@/lib/sales/contact-store";
import { listHref, type ListQuery } from "@/lib/sales/list";
import { memberName, weekOf } from "@/lib/sales/week";
import { takeContacts } from "./contacts/actions";
import { Pager } from "./Pager";

type T = ReturnType<typeof translator>;
type Contacts = Awaited<ReturnType<typeof contactList>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export function ContactsView({ q, list, today, taken, t, lang }: { q: ListQuery; list: Contacts; today: string; taken?: number; t: T; lang: Lang }) {
  const { end } = weekOf(today);
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const from = list.total === 0 ? 0 : (q.page - 1) * q.per + 1;
  const filtered = !!(q.q || q.kind || q.mine || q.archived);

  return (
    <>
      <div className="sales-bar">
        <span className="seg seg-sm" role="group" aria-label={t("sales.c.whose")}>
          <Link href={listHref(q, { mine: false, page: 1 })} aria-current={!q.mine ? "page" : undefined}>{t("sales.c.all")}</Link>
          <Link href={listHref(q, { mine: true, page: 1 })} aria-current={q.mine ? "page" : undefined}>{t("sales.c.mine")}</Link>
        </span>
        <div className="sales-tools">
          <Link className="chip-link" href={listHref(q, { archived: !q.archived, page: 1 })}>{t(q.archived ? "sales.hideArchived" : "sales.showArchived")}</Link>
          <form action={takeContacts}><button className="btn btn-inline btn-quiet">{t("sales.c.take")}</button></form>
          <Link className="btn btn-inline" href="/sales/contacts/new">{t("sales.c.add")}</Link>
        </div>
      </div>
      {taken !== undefined && <p className="ok" role="status">{taken ? t("sales.c.taken", { n: fmtInt(taken) }) : t("sales.c.takenNone")}</p>}

      <section className="db-section kpis">
        <div className="stat-grid">
          <Stat label={t("sales.w.late")} value={list.late} foot={t("sales.c.lateFoot")} tone={list.late ? "bad" : undefined} />
          <Stat label={t("sales.w.thisWeek")} value={list.week} foot={t("sales.c.weekFoot")} />
          <Stat label={t("sales.c.noOwner")} value={list.noOwner} foot={t("sales.c.noOwnerFoot")} tone={list.noOwner ? "warn" : undefined} />
          <Stat label={t("sales.c.total")} value={list.revenue + list.nonRevenue} foot={t("sales.c.totalFoot", { r: fmtInt(list.revenue), n: fmtInt(list.nonRevenue) })} />
        </div>
      </section>

      <section className="db-section">
        <article className="db-card">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.c.title")}</h2>
            <p className="card-sub">{t("sales.c.sub")}</p>
          </div></div>

          <form className="sales-search" role="search" method="get">
            <input type="hidden" name="view" value="contacts" />
            {q.mine && <input type="hidden" name="mine" value="1" />}
            {q.archived && <input type="hidden" name="archived" value="1" />}
            <label className="field sales-q">
              <span className="filter-label">{t("sales.search.label")}</span>
              <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t("sales.c.hint")} />
            </label>
            <label className="field">
              <span className="filter-label">{t("sales.c.kind")}</span>
              <span className="select-wrap">
                <select name="kind" defaultValue={q.kind}>
                  <option value="">{t("sales.c.all")}</option>
                  {CONTACT_KINDS.map((k) => <option key={k} value={k}>{t(`sales.c.kind.${k}` as Key)}</option>)}
                </select>
              </span>
            </label>
            <button className="btn btn-inline">{t("sales.search.go")}</button>
          </form>

          <p className="card-sub sales-count">
            {list.total === 0 ? t(filtered ? "sales.noResults" : "sales.c.empty")
              : t("sales.c.results", { from: fmtInt(from), to: fmtInt(Math.min(q.page * q.per, list.total)), total: fmtInt(list.total) })}
          </p>

          {list.rows.length > 0 && (
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th>{t("sales.c.col.next")}</th><th>{t("sales.c.col.name")}</th><th>{t("sales.c.kind")}</th>
                  <th>{t("sales.c.col.owner")}</th><th>{t("sales.c.col.last")}</th>
                </tr></thead>
                <tbody>
                  {list.rows.map((c) => {
                    const late = !!c.followUpOn && c.followUpOn < today;
                    const wl = c.wa ? waLink(c.wa) : null;
                    return (
                      <tr key={c.id}>
                        <td data-label={t("sales.c.col.next")}>
                          {c.followUpOn
                            ? <span className={late ? "chip st-bad" : c.followUpOn <= end ? "chip st-warn" : "chip"}>{day(c.followUpOn)}{late && ` · ${t("sales.g.late")}`}</span>
                            : <span className="muted">{t("sales.c.noDate")}</span>}
                        </td>
                        <td className="sales-org" data-label={t("sales.c.col.name")}>
                          <div>
                          <Link href={`/sales/contacts/${c.id}`}>{c.name}</Link>
                          <span className="sales-fill">{[c.role, c.org].filter(Boolean).join(" · ")}</span>
                          <span className="sales-contact">
                            {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                            {c.wa && (wl ? <a href={wl} target="_blank" rel="noopener noreferrer">{c.wa}</a> : <span>{c.wa}</span>)}
                          </span>
                          </div>
                        </td>
                        <td data-label={t("sales.c.kind")}><span className="chip plain">{t(`sales.c.kind.${c.kind}` as Key)}</span></td>
                        <td data-label={t("sales.c.col.owner")}>{c.ownerEmail ? memberName(c.ownerEmail) : <span className="muted">{t("sales.c.noOwner")}</span>}</td>
                        <td className="sales-long" data-label={t("sales.c.col.last")}>{c.notes[0]?.text ?? "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager q={q} total={list.total} t={t} />
        </article>
      </section>
    </>
  );
}

function Stat({ label, value, foot, tone }: { label: string; value: number; foot: string; tone?: "bad" | "warn" }) {
  return (
    <div className={tone ? `stat-card is-${tone}` : "stat-card"}>
      <div className="stat-top"><span className="stat-label">{label}</span></div>
      <p className="stat-num">{fmtInt(value)}</p>
      <p className="stat-foot">{foot}</p>
    </div>
  );
}
