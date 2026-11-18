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
