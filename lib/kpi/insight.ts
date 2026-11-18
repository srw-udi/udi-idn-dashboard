// lib/kpi/insight.ts — "This week's insight" on the Action AI page: which of
// the week-to-date moves is the largest, and the last two finished weeks to
// compare. Pure; the sentences are in lib/i18n.
import type { TrendKind, WeekRow, WeekToDate } from "./trend";

/** The kind whose week-to-date change is the largest relative to last week (absolute when last week was 0), or null when nothing moved. */
export function biggestMove(n: WeekToDate["n"]): TrendKind | null {
  let best: TrendKind | null = null, size = 0;
  for (const k of ["join", "start", "complete"] as TrendKind[]) {
    const { now, prev } = n[k];
    const s = now === prev ? 0 : prev ? Math.abs(now - prev) / prev : Math.abs(now - prev);
    if (s > size) { best = k; size = s; }
  }
  return best;
}

/** [last finished week, the one before], newest first; shorter when there are fewer. */
export function lastTwoFull(weeks: WeekRow[]): WeekRow[] {
  return weeks.filter((w) => w.days === 7).slice(-2).reverse();
}
