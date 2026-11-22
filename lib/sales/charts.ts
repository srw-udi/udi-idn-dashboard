// lib/sales/charts.ts — figures for the Sales charts, the dashboard's version of
// the sheet's Dashboard and Weekly Update tabs. Pure.
import { STATUSES } from "./deals";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A sort key for a "Leads on" label: "Before Sep" < "Sep Week 1" < … < "Oct Week 4";
 * a date (YYYY-MM-DD) falls in its month's week. Unknown labels sort last.
 * The labels carry no year, so the order holds within one year.
 */
export function leadsOnKey(label: string): number {
  const s = label.trim().toLowerCase().replace(/\s+/g, " ");
  const iso = s.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (iso) return Number(iso[1]) * 10 + Math.min(5, Math.ceil(Number(iso[2]) / 7));
  const before = s.match(/^before ([a-z]{3})/);
  if (before && MONTHS.includes(before[1])) return (MONTHS.indexOf(before[1]) + 1) * 10 - 1;
  const week = s.match(/^([a-z]{3})[a-z]* week (\d)/);
  if (week && MONTHS.includes(week[1])) return (MONTHS.indexOf(week[1]) + 1) * 10 + Number(week[2]);
  return Number.POSITIVE_INFINITY;
}

export type WeekRow = { label: string; open: number; won: number; dropped: number; total: number };

/** Deals per "Leads on" label and outcome, in week order; the empty label last. */
export function weeklyRows(groups: { label: string; statusId: string; n: number }[]): WeekRow[] {
  const outcome = (id: string) => STATUSES.find((s) => s.id === id)?.outcome ?? "open";
  const rows = new Map<string, WeekRow>();
  for (const g of groups) {
    const label = g.label.trim();
    const r = rows.get(label) ?? { label, open: 0, won: 0, dropped: 0, total: 0 };
    const o = outcome(g.statusId);
    if (o === "won") r.won += g.n;
    else if (o === "dropped") r.dropped += g.n;
    else r.open += g.n;
    r.total += g.n;
    rows.set(label, r);
  }
  return [...rows.values()].sort((a, b) =>
    Number(!a.label) - Number(!b.label) || leadsOnKey(a.label) - leadsOnKey(b.label) || a.label.localeCompare(b.label));
}
