// /sales?view=followups — who to contact, by date: overdue, today, this week,
// next week, later. Each row shows the latest update and the next step, and
// "Update" logs what happened without opening the account. Viewers see the
// dates and next steps; the updates themselves are for members.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { UpdateButton } from "@/components/UpdatePanel";
import { Person } from "@/components/Hero";
import { daysBetween, followGroups, isQuiet, nextDue, type BoardLead } from "@/lib/sales/board";
import { ACTIVE_STAGES } from "@/lib/sales/lead";
import { updateLead } from "./UpdateScope";
import { statusName } from "./shared";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export function FollowupsView({ leads: all, empty, today, editor, me, mine, quiet, note, t, lang }: {
  empty?: string;   // what a missing PIC or next step says (Non-Sales)
  leads: BoardLead[]; today: string; editor: boolean; me: string; mine: boolean; quiet: boolean; note: React.ReactNode; t: T; lang: Lang;
}) {
  const open = all.filter((l) => l.statusId !== "won");
  const scope = mine ? open.filter((l) => l.picEmail === me) : open;
  const quietOnes = scope.filter((l) => isQuiet(l, today));
  const { groups, noDate } = followGroups(quiet ? quietOnes : scope, today);
  const listed = groups.reduce((a, g) => a + g.leads.length, 0);
  const unplanned = (quiet ? quietOnes : scope).filter((l) => !l.followUpOn && (ACTIVE_STAGES as readonly string[]).includes(l.statusId));
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", ...(d.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) });
  const num = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", day: "numeric", month: "short" });
  const wday = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "long" });
  const to = (m: boolean, s: boolean) => `?view=followups&mine=${m ? 1 : 0}${s ? "&quiet=1" : ""}`;
  const next = nextDue(scope, today);
  const busyNow = groups.some((g) => g.id === "overdue" || g.id === "today");

  const row = (l: BoardLead, late: boolean) => (
    <li key={l.id} className={late ? "sx-row is-over" : "sx-row"}>
      <p className="sx-due">{l.followUpOn ? <><b>{num(l.followUpOn)}</b><span>{late ? t("sales.fu.late", { n: fmtInt(daysBetween(l.followUpOn, today)) }) : wday(l.followUpOn)}</span></> : <span>{t("sales.c.noDateYet")}</span>}</p>
      <div className="sx-who">
        {editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : <b>{l.org}</b>}
        {!mine && <Person name={l.picName} none={empty ?? t("sales.w.noPic")} />}
      </div>
      <div className="sx-what">
        {editor && <p>{l.last ? t("sales.fu.last", { text: l.last.text, date: day(l.last.onDay) }) : t("sales.fu.noLast")}</p>}
        <p className="is-next">{l.nextStep ? t("sales.fu.next", { text: l.nextStep }) : empty ? t("sales.fu.next", { text: empty }) : t("sales.fu.noNext")}</p>
        {!(ACTIVE_STAGES as readonly string[]).includes(l.statusId) && <span className="sx-tag is-cool">{statusName(t, l.statusId)}</span>}
      </div>
      {editor && <UpdateButton lead={updateLead(l)} label={t("sales.fu.update")} className={late || l.followUpOn === today ? "btn btn-inline" : "btn btn-inline sx-ghost"} />}
    </li>
  );

  return (
    <>
      <div className="sx-bar">
        {editor ? <nav className="sx-filters" aria-label={t("sales.fu.filter")}>
          <Link href={to(false, false)} aria-current={!mine && !quiet ? "page" : undefined}>{t("sales.w.all")} {fmtInt(open.filter((l) => l.followUpOn).length)}</Link>
          <Link href={to(true, false)} aria-current={mine && !quiet ? "page" : undefined}>{t("sales.fu.mine")} {fmtInt(open.filter((l) => l.followUpOn && l.picEmail === me).length)}</Link>
          <Link href={to(mine, !quiet)} aria-current={quiet ? "page" : undefined}>{t("sales.fu.quiet")} {fmtInt(quietOnes.length)}</Link>
        </nav> : <h2 className="sx-title">{t("sales.view.followups")}</h2>}
        {editor && <Link className="chip-link" href="?view=plan">{t("sales.fu.plan")}</Link>}
      </div>
      {note}
      {!busyNow && !quiet && <p className="sx-calm">{next ? t("sales.fu.calm", { date: day(next) }) : t("sales.fu.calmNone")}</p>}
      {quiet && listed + unplanned.length === 0 && <p className="sx-calm">{t("sales.fu.noQuiet")}</p>}
      {groups.map((g) => (
        <section key={g.id} className={`sx-group is-${g.id}`}>
          <h3>{t(`sales.fu.g.${g.id}` as Key)} <span>{fmtInt(g.leads.length)}</span></h3>
          <ul className="sx-rows">{g.leads.map((l) => row(l, g.id === "overdue"))}</ul>
        </section>
      ))}
      {noDate > 0 && unplanned.length > 0 && (
        <section className="sx-group">
          <h3>{t("sales.c.noDateYet")} <span>{fmtInt(unplanned.length)}</span></h3>
          <ul className="sx-rows">{unplanned.map((l) => row(l, false))}</ul>
        </section>
      )}
    </>
  );
}
