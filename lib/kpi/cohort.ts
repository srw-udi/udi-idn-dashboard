// lib/kpi/cohort.ts — the funnel by sign-up week: of the Launchpad people who
// signed up in a Monday-week (Jakarta), how many started, reached Session 2,
// finished the course and completed with a certificate, by today's cutoff.
// Same people and stages as the funnel (lib/lms FUNNEL_WEEKLY). Pure.
import { mondayOf } from "./trend";

export const COHORT_STAGES = ["signups", "starters", "reachedS2", "finishers", "completers"] as const;
export type CohortStage = (typeof COHORT_STAGES)[number];
export type CohortRow = { week: string } & Record<CohortStage, number>;   // week = Monday, "YYYY-MM-DD"

/** The weeks from the one holding `fromDay`, oldest first. */
export function cohortSince(rows: CohortRow[], fromDay: string): CohortRow[] {
  const from = mondayOf(fromDay);
  return rows.filter((r) => r.week >= from).sort((a, b) => (a.week < b.week ? -1 : 1));
}

/** Shown only when the weeks add up to the funnel's Launchpad totals. */
export function cohortMatches(rows: CohortRow[], lp: Record<CohortStage, number>): boolean {
  if (rows.length === 0) return false;
  return COHORT_STAGES.every((s) => rows.reduce((n, r) => n + r[s], 0) === lp[s]);
}

/** One Jakarta sign-up day and campaign link (profiles.source_campaign_id; null = none). */
export type CohortDay = { day: string; campaignId?: number | null } & Record<CohortStage, number>;

const zero = (): Record<CohortStage, number> => ({ signups: 0, starters: 0, reachedS2: 0, finishers: 0, completers: 0 });

/** Sign-up days rolled up to Monday weeks, oldest first. */
export function toWeeks(days: CohortDay[]): CohortRow[] {
  const by = new Map<string, CohortRow>();
  for (const d of days) {
    const w = mondayOf(d.day);
    const r = by.get(w) ?? { week: w, ...zero() };
    for (const s of COHORT_STAGES) r[s] += d[s];
    by.set(w, r);
  }
  return [...by.values()].sort((a, b) => (a.week < b.week ? -1 : 1));
}

/** The funnel of the people who signed up on or after `fromDay`. */
export function totalsSince(days: CohortDay[], fromDay: string): Record<CohortStage, number> {
  const t = zero();
  for (const d of days) if (d.day >= fromDay) for (const s of COHORT_STAGES) t[s] += d[s];
  return t;
}
