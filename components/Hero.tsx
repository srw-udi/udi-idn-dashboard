// The top of every page: the title, what can be done, and where it helps one row of
// columns whose fill follows the count. A column that is a link filters the
// list under it; pressing it again shows everything.
import Link from "next/link";
import type { Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import { waLink } from "@/lib/sales/parse";
import { stripDays } from "@/lib/sales/week";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export function Hero({ title, sub, tools, facts, note, back, jump, children }: {
  title: React.ReactNode; back?: { href: string; label: string }; jump?: { href: string; label: string }[]; sub?: React.ReactNode; tools?: React.ReactNode; facts?: { label: string; value: string }[]; note?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <>
      <header className="mast">
        {back && <Link className="mast-back" href={back.href}>{back.label}</Link>}
        <div className="mast-top">
          <div className="mast-head"><h2>{title}</h2>{sub}</div>
          {tools && <div className="mast-tools">{tools}</div>}
        </div>
        {!!facts?.length && <dl className="mast-facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
        {!!jump?.length && <nav className="mast-jump" aria-label={typeof title === "string" ? title : undefined}>{jump.map((j) => <a key={j.href} href={j.href}>{j.label}</a>)}</nav>}
        {children}
      </header>
      {note && <div className="mast-note">{note}</div>}
    </>
  );
}

export type Col = { id: string; value: string; label: string; foot?: React.ReactNode; fill: number; href?: string; on?: boolean; tone?: "late" | "today" | "past" | "won"; aria?: string; tip?: string };

export function Cols({ items, label, kind }: { items: Col[]; label: string; kind: "week" | "stages" | "targets" }) {
  const days = items.length - 3;   // the week strip: its columns besides late, later and no date
  return (
    <nav style={kind === "week" ? { "--days": days, "--days3": days * 3 } as React.CSSProperties : undefined} className={`cols is-${kind}`} aria-label={label}>
      {items.map((c) => {
        const cls = `col${c.tone ? ` is-${c.tone}` : ""}`;
        const body = <>
          <span className="col-fill" style={{ height: `${Math.round(Math.min(1, Math.max(0, c.fill)) * 100)}%` }} />
          <span className="col-n">{c.value}</span><span className="col-l">{c.label}</span>{c.foot && <span className="col-f">{c.foot}</span>}
        </>;
        return c.href
          ? <Link key={c.id} href={c.href} scroll={false} className={cls} aria-current={c.on ? "true" : undefined} aria-label={c.aria}>{body}</Link>
          : <div key={c.id} className={cls} title={c.tip}>{body}</div>;
      })}
    </nav>
  );
}

/** Late, the days of this week, later, no date: the same strip for leads and contacts. */
export function weekCols({ today, weekends, due, late, byDay, later, noDate, href, count, t, lang }: {
  today: string; weekends: boolean; due: string; late: number; byDay: Record<string, number>; later: number; noDate: number;
  href: { due: (d: string) => string; later?: string; noDate?: string };
  count: (n: number) => string; t: ReturnType<typeof translator>; lang: Lang;
}): Col[] {
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", ...o });
  const days = stripDays(today, weekends, byDay);
  const max = Math.max(1, late, later, noDate, ...days.map((d) => byDay[d] ?? 0));
  const col = (id: string, n: number, label: string, to?: string): Col => ({ id, value: fmtInt(n), label, fill: n / max, href: to, on: due === id });
  return [
    { ...col("late", late, t("sales.w.late"), href.due("late")), tone: late ? "late" : undefined },
    ...days.map((d): Col => {
      const n = byDay[d] ?? 0;
      const label = day(d, { weekday: "short", day: "numeric" });
      if (d < today) return { id: d, value: "–", label, fill: 0, tone: "past" };
      return { ...col(d, n, d === today ? t("sales.c.today") : label, href.due(d)), tone: d === today ? "today" : undefined,
        aria: `${day(d, { weekday: "long", day: "numeric", month: "long" })}: ${count(n)}` };
    }),
    col("later", later, t("sales.w.later"), href.later),
    col("nodate", noDate, t("sales.c.noDateYet"), href.noDate),
  ];
}

/** A person's initials; the same name always gets the same color. */
export function Initials({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = (words[0][0] + (words.length > 1 ? words.at(-1)![0] : words[0][1] ?? "")).toUpperCase();
  const tone = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % 5;
  return <span className={`pic-tag-dot p-${tone}`} aria-hidden="true">{initials}</span>;
}

export function Person({ name, none }: { name: string; none: string }) {
  if (!name) return <span className="pic-tag is-none">{none}</span>;
  return <span className="pic-tag"><Initials name={name} />{name}</span>;
}

/** WhatsApp and e-mail as buttons; the number and address are in the title. */
export function Reach({ wa, email, mail }: { wa: string; email: string; mail: string }) {
  const wl = wa ? waLink(wa) : null;
  if (!wa && !email) return null;
  return (
    <span className="reach">
      {wa && (wl ? <a href={wl} target="_blank" rel="noopener noreferrer" title={wa}>WhatsApp</a> : <span>{wa}</span>)}
      {email && <a href={`mailto:${email}`} title={email}>{mail}</a>}
    </span>
  );
}
