// lib/kpi/actions.ts — "Next actions" on the Action AI page: one per loss in
// the ranking (lib/kpi/combine.ts rankIssues), so the list follows the data
// and is never fixed. Owners follow the IDN team areas of the v0.3 draft:
// Marketing = dinda, Education & Content = kusuma, the rest (Operations,
// Partnerships) = sandy. Pure.
import type { Issue, IssueId } from "./combine";
import type { DailyRow, TrendKind } from "./trend";

export type Owner = "sandy" | "dinda" | "kusuma";
export type Action = Issue & { priority: "High" | "Medium"; owner: Owner };

const OWNER: Record<Exclude<IssueId, "cert" | "ver">, Owner> = {
  start: "dinda",    // Marketing: get sign-ups to their first lesson
  s1: "kusuma",      // Education & Content: Session 1 drop-off
  mid: "kusuma",     // Education & Content: finishing the course
  out: "sandy",      // Operations: project deployment support
};

/** Ranked losses → actions. The two biggest are High; losses under 1% are left out. */
export function nextActions(issues: { ranked: Issue[] }): Action[] {
  return issues.ranked
    .filter((i): i is Issue & { id: keyof typeof OWNER } => i.id in OWNER && i.rate >= 0.01)
    .map((i, r) => ({ ...i, priority: r < 2 ? "High" : "Medium", owner: OWNER[i.id] }));
}

/** People in the last `days` days up to and including `lastDay` (Jakarta dates), or null without daily data. */
export function lastDays(rows: DailyRow[] | null, kind: TrendKind, lastDay: string, days: number): number | null {
  if (!rows) return null;
  const end = new Date(lastDay + "T00:00:00Z");
  const start = new Date(end.getTime() - (days - 1) * 864e5).toISOString().slice(0, 10);
  return rows.filter((r) => r.kind === kind && r.day >= start && r.day <= lastDay).reduce((n, r) => n + r.n, 0);
}

/** People from `fromDay` through `lastDay` (Jakarta dates, both included), or null without daily data. */
export function sinceDay(rows: DailyRow[] | null, kind: TrendKind, fromDay: string, lastDay: string): number | null {
  if (!rows) return null;
  return rows.filter((r) => r.kind === kind && r.day >= fromDay && r.day <= lastDay).reduce((n, r) => n + r.n, 0);
}
