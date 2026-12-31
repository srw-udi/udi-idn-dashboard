// The active leads per pillar on the Sales home page: what each pillar is, who is
// in it, and the leads nobody chose a pillar for yet, one press away from one.
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt, fmtWon } from "@/lib/format";
import type { BoardLead } from "@/lib/sales/board";
import { potentialOf } from "@/lib/sales/home";
import { PILLARS } from "@/lib/sales/lead";
import { PILLAR_SERVICES, pillarBoard } from "@/lib/sales/pillars";
import { choosePillar } from "./actions";
import { OrgName, Rp } from "./HomeParts";

export function PillarBoard({ leads, rate, editor, t, lang }: { leads: BoardLead[]; rate: number; editor: boolean; t: ReturnType<typeof translator>; lang: Lang }) {
  const { pillars, untagged } = pillarBoard(leads, rate);
  const name = (p: string) => t(`sales.o.pillar.${p}` as Key);
  return (
    <section className="hm-block hm-under">
      <header><h2>{t("sales.p.title")}</h2><p>{t("sales.p.sub")}</p></header>
      <div className="pl-cols">
        {pillars.map((p) => (
          <section key={p.id}>
            <h3>{name(p.id)}<b>{fmtInt(p.leads.length)}</b></h3>
            <p className="pl-what">{t(`sales.p.${p.id}` as Key)}</p>
            {p.potential > 0 && <p className="pl-sum">{fmtWon(p.potential)}<Rp n={p.potentialIdr} lang={lang} /> <small>{t("sales.a.potential")}</small></p>}
            {p.leads.length === 0 ? <p className="sx-none">{t("sales.p.none")}</p> : (
              <ul>{p.leads.map((l) => <li key={l.id}><OrgName l={l} editor={editor} /><span>{potentialOf(l) === null ? "–" : fmtWon(potentialOf(l)!)}</span></li>)}</ul>
            )}
            <details><summary>{t("sales.p.services")}</summary><ul className="pl-serv">{PILLAR_SERVICES[p.id].map((s) => <li key={s}>{s}</li>)}</ul></details>
          </section>
        ))}
      </div>
      {untagged.length > 0 && (
        <div className="pl-un">
          <h3>{t("sales.p.untagged", { n: fmtInt(untagged.length) })}</h3>
          {editor && <p>{t("sales.p.pick")}</p>}
          <ul>{untagged.map((l) => (
            <li key={l.id}>
              <OrgName l={l} editor={editor} />
              {editor && <form action={choosePillar}>
                <input type="hidden" name="id" value={l.id} />
                {PILLARS.map((p) => <button key={p} name="pillar" value={p} aria-label={`${l.org}: ${name(p)}`}>{name(p)}</button>)}
              </form>}
            </li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}
