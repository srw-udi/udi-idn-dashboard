// The first page of /sales: who to contact this week. Leads whose next contact
// date (set by members on the plan page) is this week or already past, grouped
// by PIC, plus how many active leads have no date yet. Everyone signed in sees
// it; members also see contacts, "Contacted" and the link to the plan page.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { waLink, type Outcome } from "@/lib/sales/parse";
import { listHref, type ListQuery } from "@/lib/sales/list";
import { bucketOf, weekOf } from "@/lib/sales/week";
import type { SalesDealView, weekList } from "@/lib/sales/store";
import { contactedLead } from "./actions";
import type { SalesCard } from "@/lib/sales/prefs";
import { statusName } from "./shared";

type T = ReturnType<typeof translator>;
type Week = Awaited<ReturnType<typeof weekList>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };

export function WeekView({ q, week, today, editor, canMine, hidden, t, lang }: {
  q: ListQuery; week: Week; today: string; editor: boolean; canMine: boolean; hidden: SalesCard[]; t: T; lang: Lang;
}) {
  const { start, end } = weekOf(today);
  const day = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...opts });
  const late = week.leads.filter((l) => bucketOf({ statusId: l.statusId, followUpOn: l.global.followUpOn }, today) === "late");
  const due = week.leads.filter((l) => bucketOf({ statusId: l.statusId, followUpOn: l.global.followUpOn }, today) === "week");
  const groups = new Map<string, SalesDealView[]>();
  const shown = q.due === "late" ? late : q.due === "week" ? due : week.leads;
  for (const l of shown) {
    const k = l.pic?.name || "";
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  const byPic = [...groups].sort((a, b) => Number(!a[0]) - Number(!b[0]) || a[0].localeCompare(b[0]));
  const notScheduled = week.notScheduledNew + week.notScheduledOther;

  return (
    <>
      <div className="sales-bar">
        <p className="card-sub">{t("sales.w.range", { from: day(start, { day: "numeric", month: "short" }), to: day(end, { day: "numeric", month: "short", year: "numeric" }) })}</p>
        <div className="sales-tools">
          {canMine && (
            <span className="seg seg-sm" role="group" aria-label={t("sales.w.whose")}>
              <Link href={listHref(q, { mine: false })} aria-current={!q.mine ? "page" : undefined}>{t("sales.w.all")}</Link>
              <Link href={listHref(q, { mine: true })} aria-current={q.mine ? "page" : undefined}>{t("sales.w.mine")}</Link>
            </span>
          )}
          {editor && <Link className="btn btn-inline" href={listHref(q, { view: "plan", page: 1 })}>{t("sales.w.plan")}</Link>}
        </div>
      </div>

      {!hidden.includes("week.kpis") && <section className="db-section kpis">
        <div className="stat-grid">
          <Stat label={t("sales.w.late")} value={fmtInt(late.length)} href={listHref(q, { due: q.due === "late" ? "" : "late" })} on={q.due === "late"} tone={late.length ? "bad" : undefined} foot={t("sales.w.lateFoot")} />
          <Stat label={t("sales.w.thisWeek")} value={fmtInt(due.length)} href={listHref(q, { due: q.due === "week" ? "" : "week" })} on={q.due === "week"} foot={t("sales.w.thisWeekFoot")} />
          <Stat label={t("sales.w.notScheduled")} value={fmtInt(notScheduled)} href={editor ? listHref(q, { view: "plan", due: "", page: 1 }) : undefined} tone={week.notScheduledNew ? "warn" : undefined}
                foot={t("sales.w.notScheduledFoot", { n: fmtInt(week.notScheduledNew) })} />
          <Stat label={t("sales.w.later")} value={fmtInt(week.later)} foot={t("sales.w.laterFoot")} />
        </div>
      </section>}

      {week.leads.length > 0 && shown.length === 0 && <p className="agenda-none">{t(q.due === "late" ? "sales.c.noneLate" : "sales.c.noneDue")}</p>}
      {week.leads.length === 0 ? (
        <section className="db-section"><article className="db-card">
          <p className="empty-ok">{t(notScheduled ? "sales.w.emptyPlan" : "sales.w.empty")}</p>
          {editor && notScheduled > 0 && <p className="card-note"><Link href={listHref(q, { view: "plan", page: 1 })}>{t("sales.w.plan")}</Link></p>}
        </article></section>
      ) : byPic.map(([pic, leads]) => (
        <section className="db-section" key={pic || "none"}>
          <article className="db-card">
            <div className="card-head"><div>
              <h2 className="card-title">{pic || t("sales.w.noPic")} <span className="muted">· {fmtInt(leads.length)}</span></h2>
            </div></div>
            <div className="table-wrap">
              <table className="db-table sales-table">
                <thead><tr>
                  <th>{t("sales.w.when")}</th><th>{t("sales.col.org")}</th><th>{t("sales.col.status")}</th>
                  {editor && <th>{t("sales.col.contact")}</th>}
                  <th>{t("sales.col.nextSteps")}</th>
                  {editor && <th></th>}
                </tr></thead>
                <tbody>
                  {leads.map((l) => {
                    const isLate = (l.global.followUpOn ?? "") < today;
                    return (
                      <tr key={l.id}>
                        <td data-label={t("sales.w.when")}>
                          <span className={isLate ? "chip st-bad" : "chip"}>{day(l.global.followUpOn!, { weekday: "short", day: "numeric", month: "short" })}{isLate && ` · ${t("sales.g.late")}`}</span>
                        </td>
                        <td className="sales-org" data-label={t("sales.col.org")}>
                          {editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : l.org}
                          <span className="sales-fill">{t(`sales.p.${l.pipeline}` as Key)}{l.global.projectName && ` · ${l.global.projectName}`}</span>
                        </td>
                        <td data-label={t("sales.col.status")}><span className={CHIP[l.status.outcome]}>{statusName(t, l.statusId)}</span></td>
                        {editor && <td data-label={t("sales.col.contact")}><Contact l={l} /></td>}
                        <td className="sales-long" data-label={t("sales.col.nextSteps")}>{l.fields.nextSteps || "–"}</td>
                        {editor && (
                          <td className="num">
                            <form action={contactedLead}>
                              <input type="hidden" name="id" value={l.id} />
                              <button className="btn btn-inline btn-quiet">{t(l.statusId === "prospect" ? "sales.w.contacted" : "sales.w.done")}</button>
                            </form>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      ))}
    </>
  );
}

function Contact({ l }: { l: SalesDealView }) {
  const { name, role, email, wa } = l.contact;
  const wl = wa ? waLink(wa) : null;
  if (!name && !email && !wa) return <>–</>;
  return (
    <span className="sales-contact">
      {name && <span className="sales-contact-name">{name}</span>}
      {role && <span className="muted">{role}</span>}
      {email && <a href={`mailto:${email}`}>{email}</a>}
      {wa && (wl ? <a href={wl} target="_blank" rel="noopener noreferrer">{wa}</a> : <span>{wa}</span>)}
    </span>
  );
}

function Stat({ label, value, foot, tone, href, on }: { label: string; value: string; foot: string; tone?: "bad" | "warn"; href?: string; on?: boolean }) {
  const cls = tone ? `stat-card is-${tone}` : "stat-card";
  const body = <>
    <div className="stat-top"><span className="stat-label">{label}</span></div>
    <p className="stat-num">{value}</p>
    <p className="stat-foot">{foot}</p>
  </>;
  return href ? <Link href={href} scroll={false} className={cls} aria-current={on ? "true" : undefined}>{body}</Link> : <div className={cls}>{body}</div>;
}
