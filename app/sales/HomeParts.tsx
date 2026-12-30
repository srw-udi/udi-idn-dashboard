// What the two home pages share (HomeView for Sales, FollowHome for Non-Sales):
// the dark board with one large number and its columns, and the short table.
import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { fmtIdr, fmtInt } from "@/lib/format";

export const IN_COLUMN = 5;
export type BoardColumn = { id: string; title: string; tail: React.ReactNode; items: React.ReactNode[] };

export function Board({ title, num, sub, facts, hint, columns, more }: {
  title: string; num: React.ReactNode; sub: React.ReactNode; facts: { label: string; value: React.ReactNode; hint: string }[]; hint?: React.ReactNode; columns: BoardColumn[]; more: (n: string) => string;
}) {
  return (
    <section className="hz" aria-labelledby="hz-title">
      <div className="hz-top">
        <div className="hz-main">
          <h2 id="hz-title">{title}</h2>
          <p className="hz-num">{num}</p>
          <p className="hz-sub">{sub}</p>
        </div>
        <dl className="hz-facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd><small>{f.hint}</small></div>)}</dl>
      </div>
      {hint && <p className="hz-key">{hint}</p>}
      <div className="hz-cols">
        {columns.map((c) => (
          <section key={c.id} className={c.items.length ? undefined : "is-empty"}>
            <h3>{c.title}<span>{c.tail}</span></h3>
            <ul>{c.items.slice(0, IN_COLUMN)}</ul>
            {c.items.length > IN_COLUMN && <details><summary>{more(fmtInt(c.items.length - IN_COLUMN))}</summary><ul>{c.items.slice(IN_COLUMN)}</ul></details>}
          </section>
        ))}
      </div>
    </section>
  );
}

/** Rupiah next to a won amount, smaller; ≈ unless it was typed in rupiah. */
export const Rp = ({ n, typed = false, lang }: { n: number | null; typed?: boolean; lang: Lang }) =>
  n === null ? null : <> <span className="sx-rp">{typed ? "" : "≈ "}{fmtIdr(n, lang)}</span></>;

/** An account's name: members open it. */
export const OrgName = ({ l, editor }: { l: { id: string; org: string }; editor: boolean }) =>
  editor ? <Link href={`/sales/${l.id}`}>{l.org}</Link> : <span>{l.org}</span>;
