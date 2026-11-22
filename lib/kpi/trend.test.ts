import { test } from "node:test";
import assert from "node:assert/strict";
import { WINDOW, bucketTrend, lastPeriods, trendMatches, type DailyRow } from "./trend";

const rows: DailyRow[] = [
  { kind: "join", day: "2026-05-04", n: 3 },   // Monday
  { kind: "join", day: "2026-05-10", n: 2 },   // Sunday, same week
  { kind: "join", day: "2026-05-11", n: 1 },   // next Monday
  { kind: "start", day: "2026-05-12", n: 4 },
  { kind: "complete", day: "2026-06-01", n: 1 },
];

test("weekly buckets start on Monday and include empty weeks up to the cutoff", () => {
  const w = bucketTrend(rows, "week", "2026-06-03");
  assert.deepEqual(w.periods, ["2026-05-04", "2026-05-11", "2026-05-18", "2026-05-25", "2026-06-01"]);
  assert.deepEqual(w.series.join, [5, 1, 0, 0, 0]);
  assert.deepEqual(w.series.start, [0, 4, 0, 0, 0]);
  assert.deepEqual(w.series.complete, [0, 0, 0, 0, 1]);
});

test("monthly buckets", () => {
  const m = bucketTrend(rows, "month", "2026-06-03");
  assert.deepEqual(m.periods, ["2026-05", "2026-06"]);
  assert.deepEqual(m.series.join, [6, 0]);
  assert.deepEqual(m.series.complete, [0, 1]);
});

test("the trend is only shown when it adds up to the funnel totals", () => {
  assert.equal(trendMatches(rows, { signups: 6, starters: 4, completers: 1 }), true);
  assert.equal(trendMatches(rows, { signups: 7, starters: 4, completers: 1 }), false);
  assert.equal(trendMatches([], { signups: 0, starters: 0, completers: 0 }), false);
});

test("daily buckets: every day from the first record to the cutoff", () => {
  const d = bucketTrend(rows, "day", "2026-05-13");
  assert.equal(d.periods[0], "2026-05-04");
  assert.equal(d.periods.at(-1), "2026-05-13");
  assert.equal(d.periods.length, 10);
  assert.equal(d.series.join[0], 3);
  assert.equal(d.series.join[6], 2);
  assert.equal(d.series.start[8], 4);
});

test("recent window: only the last N periods, ending at the cutoff", () => {
  const d = lastPeriods(bucketTrend(rows, "day", "2026-05-13"), 3);
  assert.deepEqual(d.periods, ["2026-05-11", "2026-05-12", "2026-05-13"]);
  assert.deepEqual(d.series.join, [1, 0, 0]);
  assert.deepEqual(d.series.start, [0, 4, 0]);
  const all = lastPeriods(bucketTrend(rows, "month", "2026-06-03"), 12);
  assert.deepEqual(all.periods, ["2026-05", "2026-06"]);   // shorter than N: everything
});

test("window sizes per grain", () => {
  assert.deepEqual(WINDOW, { day: 30, week: 12, month: 12 });
});
