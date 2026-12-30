// /non-sales?view=home — the Sales home page with the things to follow up where
// the potential revenue is: how many, when, and who has to do each of them.
// What nobody filled in says so.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { Person } from "@/components/Hero";
import { UpdateButton } from "@/components/UpdatePanel";
import { daysBetween, type BoardLead } from "@/lib/sales/board";
import { followBoard } from "@/lib/sales/followboard";
import { Board, OrgName } from "./HomeParts";
import { updateLead } from "./UpdateScope";

type T = ReturnType<typeof translator>;
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const ROWS = 8;

export function FollowHome({ leads, today, editor, canFollow, note, t, lang }: {
  leads: BoardLead[]; today: string; editor: boolean; canFollow: boolean; note: React.ReactNode; t: T; lang: Lang;
}) {
  const b = followBoard(leads, today);
  const n = (id: string) => b.columns.find((c) => c.id === id)!.leads.length;
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", day: "numeric", month: "short" });
  const late = (l: BoardLead) => !!l.followUpOn && l.followUpOn < today;
  const empty = t("sales.ns.empty");

  const item = (l: BoardLead) => (
    <li key={l.id} className={late(l) ? "is-late" : undefined}>
      <div className="hz-name"><OrgName l={l} editor={editor} /><span>{l.followUpOn ? day(l.followUpOn) : ""}</span></div>
      <small>{t("sales.f.pic")}: {l.picName || empty}{late(l) && <b> {t("sales.fu.late", { n: fmtInt(daysBetween(l.followUpOn!, today)) })}</b>}</small>
    </li>
  );

  return (
    <>
      {note}
      <Board title={t("sales.ns.title")} num={fmtInt(b.total)} sub={t("sales.ns.sub", { late: fmtInt(n("overdue")), today: fmtInt(n("today")), week: fmtInt(n("week")) })}
        facts={[
          { label: t("sales.ns.noPic"), value: fmtInt(b.noPic), hint: t("sales.ns.ofAll", { all: fmtInt(b.total) }) },
          { label: t("sales.ns.noDate"), value: fmtInt(n("nodate")), hint: t("sales.ns.ofAll", { all: fmtInt(b.total) }) },
        ]}
        columns={b.columns.map((c) => ({ id: c.id, title: t((c.id === "nodate" ? "sales.c.noDateYet" : `sales.fu.g.${c.id}`) as Key), tail: fmtInt(c.leads.length), items: c.leads.map(item) }))}
        more={(x) => t("sales.h.more", { n: x })} />

      <div className="hm-two">
        <section className="hm-block">
          <header><h2>{t("sales.h.due", { n: fmtInt(b.urgent.length) })}</h2><p>{t("sales.ns.dueHint")}</p></header>
          {b.urgent.length === 0 ? <p className="sx-none">{t("sales.h.dueNone")}</p> : (
            <table className="hm-hot is-follow">
              <thead><tr><th>{t("sales.col.org")}</th><th>{t("sales.ns.todo")}</th><th>{t("sales.ns.when")}</th><th>{t("sales.f.pic")}</th>{editor && <th />}</tr></thead>
              <tbody>{b.urgent.slice(0, ROWS).map((l) => (
                <tr key={l.id}>
                  <td className="hm-org"><OrgName l={l} editor={editor} /><small>{t(`sales.st.${l.statusId}` as Key)}</small></td>
                  <td data-label={t("sales.ns.todo")}>{l.nextStep || <span className="sx-empty">{empty}</span>}</td>
                  <td data-label={t("sales.ns.when")} className="hm-date"><span className={`hm-when${late(l) ? " is-overdue" : l.followUpOn === today ? " is-today" : ""}`}>{l.followUpOn === today ? t("sales.fu.g.today") : day(l.followUpOn!)}</span></td>
                  <td data-label={t("sales.f.pic")}><Person name={l.picName} none={empty} /></td>
                  {editor && <td><UpdateButton lead={updateLead(l)} label={t("sales.fu.update")} className="btn btn-inline sx-ghost" /></td>}
                </tr>
              ))}</tbody>
            </table>
          )}
          {canFollow && <Link className="hm-all" href="?view=followups&mine=0">{t("sales.h.all")}</Link>}
        </section>

        <section className="hm-block">
          <header><h2>{t("sales.ns.who")}</h2><p>{t("sales.ns.whoHint")}</p></header>
          {b.people.length === 0 ? <p className="sx-none">{t("sales.fu.calmNone")}</p> : (
            <ul className="hm-people">{b.people.map((p) => (
              <li key={p.name}><Person name={p.name} none={empty} /><span>{p.late > 0 && <b className="is-late">{t("sales.h.nLate", { n: fmtInt(p.late) })}</b>} {t("sales.ns.items", { n: fmtInt(p.n) })}</span></li>
            ))}</ul>
          )}
        </section>
      </div>
    </>
  );
}
