// /sales?view=contacts — whom to follow up, and when (members only). The week
// strip counts what is late, due each day, later or without a date; every count
// filters the agenda below it. A follow-up is logged right in the list.
import Link from "next/link";
import { FollowUpForm } from "@/components/FollowUpForm";
import { OwnerSelect } from "@/components/OwnerSelect";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { CONTACT_KINDS, agendaGroup } from "@/lib/sales/contacts";
import type { contactList } from "@/lib/sales/contact-store";
import { listHref, type ListQuery } from "@/lib/sales/list";
import { memberName } from "@/lib/sales/week";
import { takeContacts } from "./contacts/actions";
import { followUpLabels, followUpQuick } from "./contacts/labels";
import { Cols, Hero, Person, Reach, weekCols } from "@/components/Hero";
import { Pager } from "./Pager";

type T = ReturnType<typeof translator>;
type Contacts = Awaited<ReturnType<typeof contactList>>;
type Row = Contacts["rows"][number];

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export function ContactsView({ q, list, today, members, notice, weekends, title, note, t, lang }: {
  weekends: boolean;
  title: string; note: React.ReactNode;
  q: ListQuery; list: Contacts; today: string; members: { email: string; name: string }[];
  notice: { taken?: number; saved?: string; err?: string }; t: T; lang: Lang;
}) {
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...o });
  const long = (d: string) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
  const heading = (g: string) => g === "late" ? t("sales.w.late") : g === "later" ? t("sales.w.later") : g === "nodate" ? t("sales.c.noDateYet")
    : g === "noowner" ? t("sales.c.noOwner") : g === "week" ? t("sales.w.thisWeek") : g === today ? `${t("sales.c.today")}, ${long(g)}` : long(g);
  const to = (due: string) => listHref(q, { due: q.due === due ? "" : due, page: 1, archived: false });   // a second press shows everyone again

  const groups: [string, Row[]][] = [];
  for (const r of list.rows) {
    const g = agendaGroup(r.followUpOn, today);
    if (groups.at(-1)?.[0] === g) groups.at(-1)![1].push(r); else groups.push([g, [r]]);
  }
  const back = "/sales" + listHref(q, {});
  const quick = followUpQuick(t, today, lang, weekends);
  const labels = followUpLabels(t);
  const nothing = list.all === 0 && !q.archived && !q.mine && !q.kind;

  return (
    <div className="agenda">
      <Hero title={title} note={note}
        sub={!nothing && <p className="mast-lead"><Link href={to("week")} scroll={false} aria-current={q.due === "week" ? "true" : undefined}>{t("sales.w.thisWeek")}: {t("sales.c.nPeople", { n: fmtInt(list.week) })}</Link></p>}
        tools={<>
          <span className="seg seg-sm" role="group" aria-label={t("sales.c.whose")}>
            <Link href={listHref(q, { mine: false, page: 1 })} aria-current={!q.mine ? "page" : undefined}>{t("sales.c.everyone")}</Link>
            <Link href={listHref(q, { mine: true, page: 1 })} aria-current={q.mine ? "page" : undefined}>{t("sales.c.mine")}</Link>
          </span>
          <Link className="btn btn-inline" href="/sales/contacts/new">{t("sales.c.add")}</Link>
        </>}>
        {!nothing && <Cols kind="week" label={t("sales.c.strip")} items={weekCols({
          today, weekends, due: q.due, late: list.late, byDay: list.byDay, later: list.later, noDate: list.noDate,
          href: { due: to, later: to("later"), noDate: to("nodate") }, count: (n) => t("sales.c.nPeople", { n: fmtInt(n) }), t, lang })} />}
      </Hero>

      {notice.taken !== undefined && <p className="ok" role="status">{notice.taken ? t("sales.c.taken", { n: fmtInt(notice.taken) }) : t("sales.c.takenNone")}</p>}
      {notice.saved && <p className="ok" role="status">{notice.saved === "none" ? t("sales.c.savedNone") : t("sales.c.savedOn", { date: long(notice.saved) })}</p>}
      {(notice.err === "empty" || notice.err === "date") && <p className="alert" role="alert">{t(`sales.c.err.${notice.err}` as Key)}</p>}

      {nothing ? (
        <article className="db-card agenda-start">
          <h2>{t("sales.c.startTitle")}</h2>
          <p>{t("sales.c.startSub")}</p>
          <form action={takeContacts}><button className="btn btn-inline">{t("sales.c.take")}</button></form>
        </article>
      ) : <>
        {list.noOwner > 0 && q.due !== "noowner" && (
          <p className="agenda-flag">{t("sales.c.ownerless", { n: fmtInt(list.noOwner) })} <Link href={to("noowner")}>{t("sales.c.ownerlessGo")}</Link></p>
        )}

        <form className="agenda-find" role="search" method="get">
          <input type="hidden" name="view" value="contacts" />
          {q.mine && <input type="hidden" name="mine" value="1" />}
          {q.archived && <input type="hidden" name="archived" value="1" />}
          {q.due && <input type="hidden" name="due" value={q.due} />}
          {q.kind && <input type="hidden" name="kind" value={q.kind} />}
          <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t("sales.c.hint")} aria-label={t("sales.search.label")} />
          <button className="btn btn-inline btn-quiet">{t("sales.search.go")}</button>
          <span className="seg seg-sm" role="group" aria-label={t("sales.c.kind")}>
            <Link href={listHref(q, { kind: "", page: 1 })} aria-current={!q.kind ? "page" : undefined}>{t("sales.c.all")}</Link>
            {CONTACT_KINDS.map((k) => <Link key={k} href={listHref(q, { kind: k, page: 1 })} aria-current={q.kind === k ? "page" : undefined}>{t(`sales.c.kind.${k}` as Key)}</Link>)}
          </span>
        </form>

        {(q.due || q.q || q.archived) && (
          <p className="agenda-now">
            {[q.archived ? t("sales.archived") : "", q.due ? heading(q.due) : "", q.q ? `“${q.q}”` : ""].filter(Boolean).join(", ")}: <b>{t("sales.c.nPeople", { n: fmtInt(list.total) })}</b>
            <Link href={listHref(q, { due: "", q: "", archived: false, page: 1 })}>{t("sales.c.showAll")}</Link>
          </p>
        )}

        {list.rows.length === 0 && <p className="agenda-none">{t(q.due === "late" ? "sales.c.noneLate" : q.due ? "sales.c.noneDue" : "sales.c.noneFound")}</p>}

        {groups.map(([g, rows]) => (
          <section key={g} className={`ag-group${g === "late" ? " is-late" : g === today ? " is-today" : ""}`}>
            <h3>{heading(g)} <span>{fmtInt(rows.length)}</span></h3>
            <ul>
              {rows.map((c) => {
                return (
                  <li key={c.id} className="ag-row">
                    <div className="ag-who">
                      <Link href={`/sales/contacts/${c.id}`}>{c.name}</Link>
                      <span>{[c.role, c.org].filter(Boolean).join(", ")}</span>
                      {(g === "late" || g === "later") && c.followUpOn && <span className="ag-when">{fmt(c.followUpOn, { day: "numeric", month: "short", year: "numeric" })}</span>}
                    </div>
                    <p className={c.notes[0] ? "ag-note" : "ag-note is-empty"}>{c.notes[0]?.text ?? t("sales.c.noNote")}</p>
                    <div className="ag-owner">
                      {c.ownerEmail ? <Person name={memberName(c.ownerEmail)} none="" />
                        : c.archivedAt ? t("sales.c.noOwner") : <OwnerSelect id={c.id} back={back} members={members} label={t("sales.c.pickOwner")} />}
                    </div>
                    <div className="ag-reach"><Reach wa={c.wa} email={c.email} mail={t("sales.c.mail")} /></div>
                    {!c.archivedAt && (
                      <details className="ag-fu">
                        <summary><span className="when-closed">{t("sales.c.fu.open")}</span><span className="when-open">{t("sales.c.fu.close")}</span></summary>
                        <FollowUpForm weekends={weekends} id={c.id} back={back} today={today} current={c.followUpOn && c.followUpOn >= today ? c.followUpOn : ""} quick={quick} L={labels} />
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <Pager q={q} total={list.total} t={t} />

        <div className="agenda-foot">
          <Link className="chip-link" href={listHref(q, { archived: !q.archived, due: "", page: 1 })}>{t(q.archived ? "sales.hideArchived" : "sales.showArchived")}</Link>
          <form action={takeContacts}><button className="chip-link">{t("sales.c.take")}</button></form>
        </div>
      </>}
    </div>
  );
}
