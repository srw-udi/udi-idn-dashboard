// /non-sales?view=home — the things to follow up: how many, what cannot wait, and
// every account by date with who has it (FollowWall.tsx). These leads have no win
// rate, so there is no radar: what counts here is a person and a date for each.
// What nobody filled in says so.
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { Initials, Person } from "@/components/Hero";
import { UpdateButton } from "@/components/UpdatePanel";
import { daysBetween, type BoardLead } from "@/lib/sales/board";
import { followBoard } from "@/lib/sales/followboard";
import { FollowWall } from "./FollowWall";
import { DueList, OrgName } from "./HomeParts";
import { picValue, statusName } from "./shared";
import { updateLead } from "./UpdateScope";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export function FollowHome({ leads, members, today, editor, canFollow, note, t, lang }: {
  leads: BoardLead[]; members: { email: string; name: string }[]; today: string; editor: boolean; canFollow: boolean; note: React.ReactNode; t: ReturnType<typeof translator>; lang: Lang;
}) {
  const b = followBoard(leads, today);
  const n = (id: string) => b.columns.find((c) => c.id === id)!.leads.length;
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", day: "numeric", month: "short" });
  const late = (l: BoardLead) => (l.followUpOn && l.followUpOn < today ? daysBetween(l.followUpOn, today) : 0);
  const empty = t("sales.ns.empty");
  const pic = (l: BoardLead) => `${t("sales.f.pic")}: ${l.picName || empty}`;
  const why = (l: BoardLead) => [late(l) ? t("sales.w2.nLate", { n: fmtInt(late(l)) }) : t("sales.fu.g.today"), pic(l), l.nextStep].filter(Boolean).join(", ");
  const [first, ...then] = b.first;

  return (
    <>
      {note}
      <section className="hz is-war" aria-labelledby="hz-title">
        <div className="hz-top">
          <div className="hz-main">
            <h2 id="hz-title">{t("sales.ns.title")}</h2>
            <p className="hz-num">{fmtInt(b.total)}</p>
            <p className="hz-sub">{t("sales.ns.sub", { late: fmtInt(n("overdue")), today: fmtInt(n("today")), week: fmtInt(n("week")) })}</p>
          </div>
          {b.total > 0 && <dl className="hz-facts"><div><dt>{t("sales.ns.ready")}</dt><dd>{fmtInt(b.ready)}</dd><small>{t("sales.ns.readyHint", { all: fmtInt(b.total) })}</small></div></dl>}
        </div>

        {first && <div className="wr-first">
          <h3><i aria-hidden />{t("sales.w2.first")}</h3>
          <div><OrgName l={first} editor={editor} /><p>{why(first)}</p></div>
          {editor && <UpdateButton lead={updateLead(first)} label={t("sales.fu.update")} className="btn btn-inline" />}
          {then.length > 0 && <p className="wr-then">{t("sales.w2.then")} {then.map((l, i) => <span key={l.id}>{i > 0 && ", "}<OrgName l={l} editor={editor} /></span>)}</p>}
        </div>}

        {b.total === 0 ? <p className="wr-none">{t("sales.fu.calmNone")}</p> : (
          <FollowWall editor={editor} members={members}
            people={b.people.map((p) => ({ name: p.name, n: p.n, label: <Person key="who" name={p.name} none={empty} /> }))}
            lanes={b.columns.map((c) => ({
              id: c.id, title: t((c.id === "nodate" ? "sales.c.noDateYet" : `sales.fu.g.${c.id}`) as Key),
              items: c.leads.map((l) => ({
                id: l.id, org: l.org, pic: l.picName, picValue: editor ? picValue({ name: l.picName, email: l.picEmail }) : "", date: l.followUpOn ?? "",
                dot: l.picName ? <Initials key="dot" name={l.picName} /> : <i key="dot" className="fw-q" aria-hidden>?</i>,
                days: late(l) ? t("sales.ns.days", { n: fmtInt(late(l)) }) : l.followUpOn && l.followUpOn !== today ? day(l.followUpOn) : "",
                info: [statusName(t, l.statusId), pic(l), l.nextStep].filter(Boolean).join(", "),
              })),
            }))}
            L={{ late: t("sales.fu.g.overdue"), today: t("sales.fu.g.today"), nopic: t("sales.ns.noPic"), nodate: t("sales.ns.noDate"), blink: t("sales.w2.blink"), who: t("sales.ns.who"),
              all: t("sales.ns.all"), none: t("sales.ns.noMatch"), more: t("sales.h.more", { n: "{n}" }), hint: t("sales.ns.hint"), saved: t("sales.ns.saved", { org: "{org}" }),
              pic: t("sales.f.pic"), picNone: empty, date: t("sales.pl.date"), save: t("sales.pl.save"), saving: t("sales.u.saving"), close: t("sales.u.close"), err: t("sales.pl.err") }} />
        )}
      </section>

      <DueList due={b.urgent} today={today} editor={editor} empty={empty} all={canFollow} t={t} lang={lang} />
    </>
  );
}
