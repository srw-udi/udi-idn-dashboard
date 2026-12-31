// /sales?view=home — how much the active leads are worth, then the war room: who is
// closest to a deal, who is hot and who has been waiting too long (WarRoom.tsx),
// when they close, and the follow-ups due this week.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt, fmtWon } from "@/lib/format";
import { UpdateButton } from "@/components/UpdatePanel";
import { Person } from "@/components/Hero";
import { daysBetween, followGroups, type BoardLead } from "@/lib/sales/board";
import { homeNumbers, horizon } from "@/lib/sales/home";
import { doFirst, radiusOf, warRoom, type WarLead } from "@/lib/sales/war";
import { idrOf, type RpRate } from "@/lib/sales/rupiah";
import { OrgName, RateLine, Rp } from "./HomeParts";
import { PillarBoard } from "./PillarBoard";
import { WarRoom } from "./WarRoom";
import { updateLead } from "./UpdateScope";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const DUE = 6;

export function HomeView({ leads, fx, before, today, editor, canFollow, note, t, lang }: {
  leads: BoardLead[]; fx: RpRate; before: { day: string; potentialKrw: number } | null; today: string; editor: boolean; canFollow: boolean; note: React.ReactNode; t: T; lang: Lang;
}) {
  const { rate } = fx;
  const n = homeNumbers(leads, today, rate);
  const war = warRoom(leads, today);
  const first = canFollow ? doFirst(war).slice(0, 3) : [];
  const columns = horizon(leads, today, rate);
  const { groups } = followGroups(leads.filter((l) => l.statusId !== "won"), today);
  const now = groups.filter((g) => g.id === "overdue" || g.id === "today" || g.id === "week");
  const due = now.flatMap((g) => g.leads.map((l) => ({ l, g: g.id })));
  const count = (id: string) => now.find((g) => g.id === id)?.leads.length ?? 0;
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...o });
  const short = (d: string) => day(d, { day: "numeric", month: "short" });
  const diff = before ? n.potential - before.potentialKrw : 0;
  const month = (id: string) => (id === "later" ? t("sales.h.later") : id === "nodate" ? t("sales.h.nodate") : day(`${id}-01`, { month: "long" }));
  const close = (l: WarLead) => (l.closeOn ? t(l.closeOn < today ? "sales.w2.closed" : "sales.w2.closes", { date: short(l.closeOn) }) : "");
  const late = (l: WarLead) => (canFollow && l.lateDays > 0 ? t("sales.w2.nLate", { n: fmtInt(l.lateDays) }) : "");
  const why = (l: WarLead) => [l.hot && t("sales.w2.hot"), late(l), l.soon && close(l), l.winRate !== null && `${t("sales.u.win")} ${l.winRate}%`].filter(Boolean).join(", ");
  const dated = columns.some((c) => c.id !== "nodate" && c.leads.length > 0);
  const facts = [
    { label: t("sales.h.total"), value: <>{fmtWon(n.total)}{n.withBudget > 0 && <Rp n={n.totalIdr} lang={lang} />}</>, hint: t("sales.h.budgets", { n: fmtInt(n.withBudget), all: fmtInt(n.active) }) },
    { label: t("sales.h.close"), value: n.closeDays === null ? "–" : t("sales.h.days", { n: fmtInt(n.closeDays) }), hint: t(n.closeDays === null ? "sales.h.closeFew" : "sales.h.closeHint", { n: fmtInt(n.closed) }) },
  ];

  return (
    <>
      {note}
      <section className="hz is-war" aria-labelledby="hz-title">
        <div className="hz-top">
          <div className="hz-main">
            <h2 id="hz-title">{t("sales.h.potential")}</h2>
            <p className="hz-num">{fmtWon(n.potential)}{n.counted > 0 && <Rp n={n.potentialIdr} lang={lang} />}</p>
            <p className="hz-sub">{t("sales.h.from", { n: fmtInt(n.counted), all: fmtInt(n.active) })}
              {before && Math.abs(diff) >= 1000 && <> <b>{t(diff > 0 ? "sales.h.up" : "sales.h.down", { v: fmtWon(Math.abs(diff)), date: short(before.day) })}</b></>}</p>
          </div>
          <dl className="hz-facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd><small>{f.hint}</small></div>)}</dl>
        </div>

        {war.length === 0 ? <p className="wr-none">{t("sales.w2.none")}</p> : <>
          {first.length > 0 && <div className="wr-first">
            <h3><i aria-hidden />{t("sales.w2.first")}</h3>
            <div><OrgName l={first[0]} editor={editor} /><p>{why(first[0])}</p></div>
            {editor && <UpdateButton lead={updateLead(first[0])} label={t("sales.fu.update")} className="btn btn-inline" />}
            {first.length > 1 && <p className="wr-then">{t("sales.w2.then")} {first.slice(1).map((l, i) => <span key={l.id}>{i > 0 && ", "}<OrgName l={l} editor={editor} /></span>)}</p>}
          </div>}
          <WarRoom lamps={canFollow ? ["hot", "late", "soon"] : ["hot", "soon"]} rings={[75, 50, 25, 0].map((w) => ({ label: `${w}%`, r: radiusOf(w) }))}
            L={{ ...Object.fromEntries(["title", "deal", "all", "hot", "hotHint", "late", "lateHint", "soon", "soonHint", "blink", "less"].map((k) => [k, t(`sales.w2.${k}` as Key)])), more: t("sales.h.more", { n: "{n}" }) }}
            rows={war.map((l) => ({
              id: l.id, org: l.org, href: editor ? `/sales/${l.id}` : null, stage: t(`sales.stage.${l.statusId}` as Key), next: l.nextStep || t("sales.fu.noNext"),
              win: l.winRate === null ? "–" : `${l.winRate}%`,
              money: l.krw !== null ? <>{fmtWon(l.krw)}<Rp n={idrOf(l, rate)} typed={l.local !== null} lang={lang} /></> : editor ? <Link href={`/sales/${l.id}/edit#money`}>{t("sales.a.addBudget")}</Link> : t("sales.h.noBudget"),
              hot: l.hot, late: late(l), soon: l.soon,
              close: close(l), x: l.x, y: l.y, size: l.size,
            }))} />
          <div className="wr-when">
            <h3>{t("sales.w2.when")}</h3>
            {!dated ? <p>{t("sales.w2.noDates", { n: fmtInt(war.length) })}</p> : (
              <dl>{columns.map((c) => <div key={c.id} data-empty={c.leads.length === 0 || undefined}><dt>{month(c.id)}</dt>
                <dd>{c.potential > 0 ? <>{fmtWon(c.potential)}<Rp n={c.potentialIdr} lang={lang} /></> : "–"}</dd><small>{c.leads.length ? t("sales.w2.leads", { n: fmtInt(c.leads.length) }) : t("sales.h.none")}</small></div>)}</dl>
            )}
          </div>
        </>}
        <p className="wr-key">{war.length > 0 && <>{t("sales.w2.key")} </>}<RateLine fx={fx} t={t} lang={lang} /></p>
      </section>

      {war.length > 0 && <PillarBoard leads={leads} rate={rate} editor={editor} t={t} lang={lang} />}

      {canFollow && <section className="hm-block hm-under">
          <header><h2>{t("sales.h.due", { n: fmtInt(due.length) })}</h2>
            <p>{count("overdue") > 0 && <b className="is-late">{t("sales.h.nLate", { n: fmtInt(count("overdue")) })}</b>} {t("sales.h.nToday", { n: fmtInt(count("today")) })}</p></header>
          {due.length === 0 ? <p className="sx-none">{t("sales.h.dueNone")}</p> : (
            <ul className="hm-due is-wide">{due.slice(0, DUE).map(({ l, g }) => (
              <li key={l.id}>
                <span className={`hm-when is-${g}`}>{g === "overdue" ? t("sales.fu.late", { n: fmtInt(daysBetween(l.followUpOn!, today)) }) : g === "today" ? t("sales.fu.g.today") : day(l.followUpOn!, { weekday: "long" })}</span>
                <div><OrgName l={l} editor={editor} /><p>{l.nextStep || t("sales.fu.noNext")}</p><Person name={l.picName} none={t("sales.w.noPic")} /></div>
                {editor && <UpdateButton lead={updateLead(l)} label={t("sales.fu.update")} className="btn btn-inline sx-ghost" />}
              </li>
            ))}</ul>
          )}
          <Link className="hm-all" href="?view=followups&mine=0">{t("sales.h.all")}</Link>
        </section>}
    </>
  );
}
