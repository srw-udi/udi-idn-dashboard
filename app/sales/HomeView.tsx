// /sales?view=home — how much the active leads are worth and when they close,
// then what to do about it: the hot leads and the follow-ups due this week.
// In the horizon every lead is one bar: its length is the value, the filled
// part the win rate, so the filled lengths add up to the potential revenue.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt, fmtWon } from "@/lib/format";
import { UpdateButton } from "@/components/UpdatePanel";
import { Person } from "@/components/Hero";
import { daysBetween, followGroups, type BoardLead } from "@/lib/sales/board";
import { homeNumbers, horizon, hotLeads, potentialOf, type HorizonLead } from "@/lib/sales/home";
import { updateLead } from "./UpdateScope";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const IN_COLUMN = 5, HOT = 6, DUE = 6;

export function HomeView({ leads, before, today, editor, canFollow, note, t, lang }: {
  leads: BoardLead[]; before: { day: string; potentialKrw: number } | null; today: string; editor: boolean; canFollow: boolean; note: React.ReactNode; t: T; lang: Lang;
}) {
  const n = homeNumbers(leads, today);
  const columns = horizon(leads, today);
  const hot = hotLeads(leads);
  const { groups } = followGroups(leads.filter((l) => l.statusId !== "won"), today);
  const now = groups.filter((g) => g.id === "overdue" || g.id === "today" || g.id === "week");
  const due = now.flatMap((g) => g.leads.map((l) => ({ l, g: g.id })));
  const count = (id: string) => now.find((g) => g.id === id)?.leads.length ?? 0;
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...o });
  const short = (d: string) => day(d, { day: "numeric", month: "short" });
  const diff = before ? n.potential - before.potentialKrw : 0;
  const name = (l: { id: string; org: string }) => (editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : <span>{l.org}</span>);

  const bar = (l: HorizonLead) => (
    <li key={l.id} className={l.late ? "is-late" : undefined}>
      <div className="hz-name">{name(l)}<span>{l.krw === null ? t("sales.h.noBudget") : fmtWon(l.krw)}</span></div>
      <div className="hz-bar" style={{ width: l.krw === null ? "100%" : `${l.width}%` }} data-empty={l.krw === null || undefined}>
        <i style={{ width: `${l.krw === null ? 0 : l.winRate ?? 0}%` }} />
      </div>
      <small>{l.winRate === null ? t("sales.h.noWin") : `${l.winRate}%`}{l.closeOn && `, ${short(l.closeOn)}`}{l.late && <b> {t("sales.h.passed")}</b>}</small>
    </li>
  );

  return (
    <>
      {note}
      <section className="hz" aria-labelledby="hz-title">
        <div className="hz-top">
          <div className="hz-main">
            <h2 id="hz-title">{t("sales.h.potential")}</h2>
            <p className="hz-num">{fmtWon(n.potential)}</p>
            <p className="hz-sub">{t("sales.h.from", { n: fmtInt(n.counted), all: fmtInt(n.active) })}
              {before && Math.abs(diff) >= 1000 && <> <b>{t(diff > 0 ? "sales.h.up" : "sales.h.down", { v: fmtWon(Math.abs(diff)), date: short(before.day) })}</b></>}</p>
          </div>
          <dl className="hz-facts">
            <div><dt>{t("sales.h.total")}</dt><dd>{fmtWon(n.total)}</dd><small>{t("sales.h.budgets", { n: fmtInt(n.withBudget), all: fmtInt(n.active) })}</small></div>
            <div><dt>{t("sales.h.close")}</dt><dd>{n.closeDays === null ? "–" : t("sales.h.days", { n: fmtInt(n.closeDays) })}</dd><small>{n.closeDays === null ? t("sales.h.closeFew", { n: fmtInt(n.closed) }) : t("sales.h.closeHint", { n: fmtInt(n.closed) })}</small></div>
          </dl>
        </div>
        <p className="hz-key"><span className="hz-bar"><i style={{ width: "55%" }} /></span>{t("sales.h.key")}</p>
        <div className="hz-cols">
          {columns.map((c) => (
            <section key={c.id} className={c.leads.length ? undefined : "is-empty"}>
              <h3>{c.id === "later" ? t("sales.h.later") : c.id === "nodate" ? t("sales.h.nodate") : day(`${c.id}-01`, { month: "long" })}
                <span>{c.potential > 0 ? fmtWon(c.potential) : c.leads.length ? "–" : t("sales.h.none")}</span></h3>
              <ul>{c.leads.slice(0, IN_COLUMN).map(bar)}</ul>
              {c.leads.length > IN_COLUMN && <details><summary>{t("sales.h.more", { n: fmtInt(c.leads.length - IN_COLUMN) })}</summary><ul>{c.leads.slice(IN_COLUMN).map(bar)}</ul></details>}
            </section>
          ))}
        </div>
      </section>

      <div className="hm-two">
        <section className="hm-block">
          <header><h2>{t("sales.h.hot")}</h2><p>{t("sales.h.hotHint")}</p></header>
          {hot.length === 0 ? <p className="sx-none">{t("sales.h.hotNone")}</p> : (
            <table className="hm-hot">
              <thead><tr><th>{t("sales.col.org")}</th><th>{t("sales.u.next")}</th><th>{t("sales.f.closeOn")}</th><th className="num">{t("sales.u.win")}</th><th className="num">{t("sales.a.potential")}</th></tr></thead>
              <tbody>{hot.slice(0, HOT).map((l) => {
                const p = potentialOf(l);
                return (
                  <tr key={l.id}>
                    <td className="hm-org">{name(l)}<small>{t(`sales.stage.${l.statusId}` as Key)}{l.pillar && `, ${t(`sales.o.pillar.${l.pillar}` as Key)}`}</small></td>
                    <td data-label={t("sales.u.next")}>{l.nextStep || t("sales.fu.noNext")}</td>
                    <td data-label={t("sales.f.closeOn")} className="hm-date">{l.closeOn ? short(l.closeOn) : "–"}</td>
                    <td data-label={t("sales.u.win")} className="num">{l.winRate}%</td>
                    <td data-label={t("sales.a.potential")} className="num"><b>{p !== null ? fmtWon(p) : editor ? <Link href={`/sales/${l.id}/edit#money`}>{t("sales.a.addBudget")}</Link> : "–"}</b></td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </section>

        {canFollow && <section className="hm-block">
          <header><h2>{t("sales.h.due", { n: fmtInt(due.length) })}</h2>
            <p>{count("overdue") > 0 && <b className="is-late">{t("sales.h.nLate", { n: fmtInt(count("overdue")) })}</b>} {t("sales.h.nToday", { n: fmtInt(count("today")) })}</p></header>
          {due.length === 0 ? <p className="sx-none">{t("sales.h.dueNone")}</p> : (
            <ul className="hm-due">{due.slice(0, DUE).map(({ l, g }) => (
              <li key={l.id}>
                <span className={`hm-when is-${g}`}>{g === "overdue" ? t("sales.fu.late", { n: fmtInt(daysBetween(l.followUpOn!, today)) }) : g === "today" ? t("sales.fu.g.today") : day(l.followUpOn!, { weekday: "long" })}</span>
                <div>{name(l)}<p>{l.nextStep || t("sales.fu.noNext")}</p><Person name={l.picName} none={t("sales.w.noPic")} /></div>
                {editor && <UpdateButton lead={updateLead(l)} label={t("sales.fu.update")} className="btn btn-inline sx-ghost" />}
              </li>
            ))}</ul>
          )}
          <Link className="hm-all" href="?view=followups&mine=0">{t("sales.h.all")}</Link>
        </section>}
      </div>
    </>
  );
}
