import { test } from "node:test";
import assert from "node:assert/strict";
import { cohortMatches, cohortSince, type CohortRow } from "./cohort";

const row = (week: string, signups: number, starters: number, reachedS2: number, finishers: number, completers: number): CohortRow =>
  ({ week, signups, starters, reachedS2, finishers, completers });
const rows = [
  row("2026-10-19", 100, 50, 30, 10, 8),
  row("2026-10-26", 120, 40, 20, 12, 10),
  row("2026-11-02", 500, 300, 100, 60, 50),
];

test("cohorts from the week holding the campaign start, oldest first", () => {
  assert.deepEqual(cohortSince(rows, "2026-10-28").map((r) => r.week), ["2026-10-26", "2026-11-02"]);
});

test("cohorts are used only when they add up to the funnel's Launchpad totals", () => {
  const lp = { signups: 720, starters: 390, reachedS2: 150, finishers: 82, completers: 68 };
  assert.equal(cohortMatches(rows, lp), true);
  assert.equal(cohortMatches(rows, { ...lp, completers: 67 }), false);
  assert.equal(cohortMatches([], lp), false);
});
