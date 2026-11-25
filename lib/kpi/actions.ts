// lib/kpi/actions.ts — "Next actions" on the Action AI page: one per loss in
// the ranking (lib/kpi/combine.ts rankIssues), so the list follows the data
// and is never fixed. Owners follow the IDN team areas of the v0.3 draft:
// Marketing = dinda, Education & Content = kusuma, the rest (Operations,
// Partnerships) = sandy. Pure.
import { combine, rankIssues, type Combined, type Issue, type IssueId } from "./combine";
import { cohortMatches, toWeeks, totalsSince, type CohortDay, type CohortStage } from "./cohort";
import { campaignFunnelTotals } from "./campaigns";
import { LEGACY } from "./legacy";
import type { DailyRow, TrendKind } from "./trend";
import type { QualityRow } from "@/lib/lms/figures";

/** The internship campaign started on 28 Oct 2026 (Jakarta); its funnel counts from that day. */
export const CAMPAIGN_START = "2026-10-28";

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

export type ActionScope = { combined: Combined; issues: ReturnType<typeof rankIssues>; actions: Action[] };

/**
 * The next actions of one run, for the page and for the AI suggestions alike:
 * all time (Launchpad + Legacy), and the internship campaign — Launchpad people
 * who signed up from CAMPAIGN_START — only when the sign-up days add up to the
 * funnel. The campaign has no working-link check, so it ends at Completed.
 */
export function actionScopes(q: Pick<QualityRow, "launchpad">, cohort: CohortDay[] | null): { all: ActionScope; camp: ActionScope | null } {
  const all = scopeOf(combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality));
  if (!cohort || !cohortMatches(toWeeks(cohort), q.launchpad)) return { all, camp: null };
  return { all, camp: scopeOf(launchpadOnly(totalsSince(cohort, CAMPAIGN_START))) };
}

const scopeOf = (combined: Combined): ActionScope => {
  const issues = rankIssues(combined);
  return { combined, issues, actions: nextActions(issues) };
};

/**
 * A Launchpad-only funnel from sign-up-day totals (the internship campaign, a
 * campaign link): no Legacy part, and no working-link check, so it ends at Completed.
 */
export function launchpadOnly(tot: Record<CohortStage, number>): Combined {
  const part = (n: number) => ({ launchpad: n, legacy: 0, adjustment: 0, total: n });
  return { signups: part(tot.signups), starters: part(tot.starters), reachedS2: part(tot.reachedS2),
    finishers: part(tot.finishers), completers: part(tot.completers), validCompleters: part(tot.completers), paired: part(0) };
}

/** Each tracked campaign link's funnel and next actions, from its sign-up-day rows; [] without rows. */
export function linkScopes(cohort: CohortDay[] | null, links: { ids: number[]; code: string; label: string | null }[]): { code: string; label: string | null; scope: ActionScope }[] {
  if (!cohort) return [];
  return links.map((l) => ({ code: l.code, label: l.label, scope: scopeOf(launchpadOnly(campaignFunnelTotals(cohort, l.ids))) }));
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
