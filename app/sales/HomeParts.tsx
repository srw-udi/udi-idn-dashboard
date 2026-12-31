// What the two home pages share (HomeView for Sales, FollowHome for Non-Sales):
// the follow-ups due this week, amounts in rupiah and account names.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import type { RpRate } from "@/lib/sales/rupiah";
import { fmtIdr, fmtInt } from "@/lib/format";
import { Person } from "@/components/Hero";
import { UpdateButton } from "@/components/UpdatePanel";
import { daysBetween, type BoardLead } from "@/lib/sales/board";
import { updateLead } from "./UpdateScope";

/** Rupiah next to a won amount, smaller; ≈ unless it was typed in rupiah. */
export const Rp = ({ n, typed = false, lang }: { n: number | null; typed?: boolean; lang: Lang }) =>
  n === null ? null : <> <span className="sx-rp">{typed ? "" : "≈ "}{fmtIdr(n, lang)}</span></>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
/** Which rate the rupiah uses: whose day it is, and when it was read. */
export function RateLine({ fx, t, lang }: { fx: RpRate; t: ReturnType<typeof translator>; lang: Lang }) {
  const n = (x: number, d: number) => x.toLocaleString(LOCALE[lang], { maximumFractionDigits: d });
  if (!fx.week) return <span>{t(`sales.rp.${fx.from}` as Key, { rate: n(fx.rate, 6) })}</span>;
  return <span>{t("sales.rp.week", { idr: n(fx.week.idr, 2),
    day: new Date(fx.week.day + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "long", day: "numeric", month: "short", year: "numeric" }),
    at: new Date(fx.week.at).toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</span>;
}

/** An account's name: members open it. */
export const OrgName = ({ l, editor }: { l: { id: string; org: string }; editor: boolean }) =>
  editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : <span>{l.org}</span>;

const DUE = 6;
/** The follow-ups due this week, the most overdue first. empty: what a missing PIC or next step says. */
export function DueList({ due, today, editor, empty, all = true, t, lang }: { due: BoardLead[]; today: string; editor: boolean; empty?: string; all?: boolean; t: ReturnType<typeof translator>; lang: Lang }) {
  const late = due.filter((l) => l.followUpOn! < today).length, now = due.filter((l) => l.followUpOn === today).length;
  const when = (d: string) => d < today ? t("sales.fu.late", { n: fmtInt(daysBetween(d, today)) }) : d === today ? t("sales.fu.g.today")
    : new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "long" });
  return (
    <section className="hm-block hm-under">
      <header><h2>{t("sales.h.due", { n: fmtInt(due.length) })}</h2>
        <p>{late > 0 && <b className="is-late">{t("sales.h.nLate", { n: fmtInt(late) })}</b>} {t("sales.h.nToday", { n: fmtInt(now) })}</p></header>
      {due.length === 0 ? <p className="sx-none">{t("sales.h.dueNone")}</p> : (
        <ul className="hm-due is-wide">{due.slice(0, DUE).map((l) => (
          <li key={l.id}>
            <span className={`hm-when is-${l.followUpOn! < today ? "overdue" : l.followUpOn === today ? "today" : "week"}`}>{when(l.followUpOn!)}</span>
            <div><OrgName l={l} editor={editor} /><p>{l.nextStep || (empty ? t("sales.fu.next", { text: empty }) : t("sales.fu.noNext"))}</p><Person name={l.picName} none={empty ? `${t("sales.f.pic")}: ${empty}` : t("sales.w.noPic")} /></div>
            {editor && <UpdateButton lead={updateLead(l)} label={t("sales.fu.update")} className="btn btn-inline sx-ghost" />}
          </li>
        ))}</ul>
      )}
      {all && <Link className="hm-all" href="?view=followups&mine=0">{t("sales.h.all")}</Link>}
    </section>
  );
}
