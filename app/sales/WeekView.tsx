// The first page of /sales: which leads to contact this week. Leads whose next
// contact date (set by members on the plan page) is this week or already past,
// listed by day with the PIC on each row. Every count filters the list.
// Everyone signed in sees it; members also see contacts, "Contacted" and the
// link to the plan page.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import type { Outcome } from "@/lib/sales/parse";
import { agendaGroup } from "@/lib/sales/contacts";
import { listHref, type ListQuery } from "@/lib/sales/list";
import { weekOf } from "@/lib/sales/week";
import type { SalesDealView, weekList } from "@/lib/sales/store";
import { contactedLead } from "./actions";
import type { SalesCard } from "@/lib/sales/prefs";
import { Cols, Hero, Person, Reach, weekCols } from "@/components/Hero";
import { statusName } from "./shared";

type T = ReturnType<typeof translator>;
type Week = Awaited<ReturnType<typeof weekList>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };

export function WeekView({ q, week, today, editor, canMine, hidden, weekends, title, sub, note, t, lang }: {
  weekends: boolean;
  q: ListQuery; week: Week; today: string; editor: boolean; canMine: boolean; hidden: SalesCard[]; title: string; sub: React.ReactNode; note: React.ReactNode; t: T; lang: Lang;
}) {
  const { start, end } = weekOf(today);
  const day = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...opts });
  const long = (d: string) => day(d, { weekday: "long", day: "numeric", month: "long" });
  const count = (n: number) => t("sales.w.nLeads", { n: fmtInt(n) });
  const all = new Map<string, SalesDealView[]>();   // "late" or a day of this week; the leads come sorted by date
  for (const l of week.leads) {
    const g = agendaGroup(l.global.followUpOn, today);
    all.set(g, [...(all.get(g) ?? []), l]);
  }
  const late = all.get("late")?.length ?? 0;
  const byDay = Object.fromEntries([...all].filter(([g]) => g !== "late").map(([g, ls]) => [g, ls.length]));
  const due = q.due === "late" || q.due === "week" || (q.due >= today && q.due <= end) ? q.due : "";
  const groups = [...all].filter(([g]) => !due || g === due || (due === "week" && g !== "late"));
  const notScheduled = week.notScheduledNew + week.notScheduledOther;
  const to = (d: string) => listHref(q, { due: due === d ? "" : d });
  const plan = listHref(q, { view: "plan", due: "", page: 1 });
  const heading = (g: string) => g === "late" ? t("sales.w.late") : g === "week" ? t("sales.w.thisWeek") : g === today ? `${t("sales.c.today")}, ${long(g)}` : long(g);

  return (
    <>
      <Hero title={title} note={note} sub={<>
        <p className="mast-lead"><span>{t("sales.w.range", { from: day(start, { day: "numeric", month: "short" }), to: day(end, { day: "numeric", month: "short", year: "numeric" }) })}</span>
          {!hidden.includes("week.kpis") && <Link href={to("week")} scroll={false} aria-current={due === "week" ? "true" : undefined}>{t("sales.w.thisWeek")}: {count(week.leads.length - late)}</Link>}</p>
        {sub}
      </>} tools={<>
        {canMine && (
          <span className="seg seg-sm" role="group" aria-label={t("sales.w.whose")}>
            <Link href={listHref(q, { mine: false })} aria-current={!q.mine ? "page" : undefined}>{t("sales.w.all")}</Link>
            <Link href={listHref(q, { mine: true })} aria-current={q.mine ? "page" : undefined}>{t("sales.w.mine")}</Link>
          </span>
        )}
        {editor && <Link className="btn btn-inline" href={plan}>{t("sales.w.plan")}</Link>}
      </>}>
        {!hidden.includes("week.kpis") && <Cols kind="week" label={t("sales.c.strip")} items={weekCols({
          today, weekends, due, late, byDay, later: week.later, noDate: notScheduled, href: { due: to, noDate: editor ? plan : undefined }, count, t, lang })} />}
      </Hero>

      {due && (
        <p className="agenda-now">{heading(due)}: <b>{count(groups.reduce((a, [, ls]) => a + ls.length, 0))}</b>
          <Link href={listHref(q, { due: "" })} scroll={false}>{t("sales.c.showAll")}</Link></p>
      )}
      {week.leads.length > 0 && groups.length === 0 && <p className="agenda-none">{t(due === "late" ? "sales.c.noneLate" : "sales.c.noneDue")}</p>}
      {week.leads.length === 0 && (
        <article className="db-card agenda-start">
          <p>{t(notScheduled ? "sales.w.emptyPlan" : "sales.w.empty")}</p>
          {editor && notScheduled > 0 && <Link className="btn btn-inline" href={plan}>{t("sales.w.plan")}</Link>}
        </article>
      )}

      {groups.map(([g, leads]) => (
        <section key={g} className={`ag-group${g === "late" ? " is-late" : ""}`}>
          <h3>{heading(g)} <span>{fmtInt(leads.length)}</span></h3>
          <ul>
            {leads.map((l) => (
              <li key={l.id} className={editor ? "lead-row" : "lead-row is-viewer"}>
                <div className="ag-who">
                  {editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : <b>{l.org}</b>}
                  <span>{[t(`sales.p.${l.pipeline}` as Key), l.global.projectName].filter(Boolean).join(", ")}</span>
                  {g === "late" && <span className="ag-when">{day(l.global.followUpOn!, { weekday: "short", day: "numeric", month: "short" })}</span>}
                </div>
                <div className="lead-next">
                  <p>{l.fields.nextSteps || "–"}</p>
                  <span className={CHIP[l.status.outcome]}>{statusName(t, l.statusId)}</span>
                </div>
                {editor && (
                  <div className="lead-contact">
                    {l.contact.name && <span title={l.contact.role || undefined}>{l.contact.name}</span>}
                    <Reach wa={l.contact.wa} email={l.contact.email} mail={t("sales.c.mail")} />
                  </div>
                )}
                <Person name={l.pic?.name ?? ""} none={t("sales.w.noPic")} />
                {editor && (
                  <form action={contactedLead}>
                    <input type="hidden" name="id" value={l.id} />
                    <button className="btn btn-inline">{t(l.statusId === "prospect" ? "sales.w.contacted" : "sales.w.done")}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
