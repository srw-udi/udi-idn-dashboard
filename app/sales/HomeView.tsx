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
import { homeNumbers, horizon, hotLeads, potentialIdrOf, potentialOf, type HorizonLead } from "@/lib/sales/home";
import { idrOf, shownRate } from "@/lib/sales/rupiah";
import { Board, OrgName, Rp } from "./HomeParts";
import { updateLead } from "./UpdateScope";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const HOT = 6, DUE = 6;

export function HomeView({ leads, rate, before, today, editor, canFollow, note, t, lang }: {
  leads: BoardLead[]; rate: number | null; before: { day: string; potentialKrw: number } | null; today: string; editor: boolean; canFollow: boolean; note: React.ReactNode; t: T; lang: Lang;
}) {
  const n = homeNumbers(leads, today, rate);
  const columns = horizon(leads, today, rate);
  const hot = hotLeads(leads);
  const { groups } = followGroups(leads.filter((l) => l.statusId !== "won"), today);
  const now = groups.filter((g) => g.id === "overdue" || g.id === "today" || g.id === "week");
  const due = now.flatMap((g) => g.leads.map((l) => ({ l, g: g.id })));
  const count = (id: string) => now.find((g) => g.id === id)?.leads.length ?? 0;
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...o });
  const short = (d: string) => day(d, { day: "numeric", month: "short" });
  const diff = before ? n.potential - before.potentialKrw : 0;
  const name = (l: { id: string; org: string }) => <OrgName l={l} editor={editor} />;

  const bar = (l: HorizonLead) => (
    <li key={l.id} className={l.late ? "is-late" : undefined}>
      <div className="hz-name">{name(l)}<span>{l.krw === null ? t("sales.h.noBudget") : <>{fmtWon(l.krw)}<Rp n={idrOf(l, rate)} typed={l.local !== null} lang={lang} /></>}</span></div>
      <div className="hz-bar" style={{ width: l.krw === null ? "100%" : `${l.width}%` }} data-empty={l.krw === null || undefined}>
        <i style={{ width: `${l.krw === null ? 0 : l.winRate ?? 0}%` }} />
      </div>
      <small>{l.winRate === null ? t("sales.h.noWin") : `${l.winRate}%`}{l.closeOn && `, ${short(l.closeOn)}`}{l.late && <b> {t("sales.h.passed")}</b>}</small>
    </li>
  );

  return (
    <>
      {note}
      <Board title={t("sales.h.potential")} num={<>{fmtWon(n.potential)}{n.counted > 0 && <Rp n={n.potentialIdr} lang={lang} />}</>}
        sub={<>{t("sales.h.from", { n: fmtInt(n.counted), all: fmtInt(n.active) })}
          {before && Math.abs(diff) >= 1000 && <> <b>{t(diff > 0 ? "sales.h.up" : "sales.h.down", { v: fmtWon(Math.abs(diff)), date: short(before.day) })}</b></>}</>}
        facts={[
          { label: t("sales.h.total"), value: <>{fmtWon(n.total)}{n.withBudget > 0 && <Rp n={n.totalIdr} lang={lang} />}</>, hint: t("sales.h.budgets", { n: fmtInt(n.withBudget), all: fmtInt(n.active) }) },
          { label: t("sales.h.close"), value: n.closeDays === null ? "–" : t("sales.h.days", { n: fmtInt(n.closeDays) }), hint: t(n.closeDays === null ? "sales.h.closeFew" : "sales.h.closeHint", { n: fmtInt(n.closed) }) },
        ]}
        hint={<><span className="hz-bar"><i style={{ width: "55%" }} /></span>{t("sales.h.key")} {t(rate ? "sales.h.rate" : "sales.h.rateHq", { rate: shownRate(rate).toLocaleString(LOCALE[lang], { maximumFractionDigits: 6 }) })}</>}
        columns={columns.map((c) => ({
          id: c.id, title: c.id === "later" ? t("sales.h.later") : c.id === "nodate" ? t("sales.h.nodate") : day(`${c.id}-01`, { month: "long" }),
          tail: c.potential > 0 ? <>{fmtWon(c.potential)}<Rp n={c.potentialIdr} lang={lang} /></> : c.leads.length ? "–" : t("sales.h.none"), items: c.leads.map(bar),
        }))}
        more={(x) => t("sales.h.more", { n: x })} />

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
                    <td data-label={t("sales.a.potential")} className="num"><b>{p !== null ? <>{fmtWon(p)}<Rp n={potentialIdrOf(l, rate)} typed={l.local !== null} lang={lang} /></> : editor ? <Link href={`/sales/${l.id}/edit#money`}>{t("sales.a.addBudget")}</Link> : "–"}</b></td>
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
