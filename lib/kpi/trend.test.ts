import { test } from "node:test";
import assert from "node:assert/strict";
import { WINDOW, bucketTrend, lastPeriods, trendMatches, weekToDate, weeksSince, type DailyRow } from "./trend";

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

const wk: DailyRow[] = [
  { kind: "join", day: "2026-10-27", n: 50 },   // Tue, in the campaign week (Mon 26 Oct)
  { kind: "join", day: "2026-11-09", n: 4 },    // Mon last week
  { kind: "join", day: "2026-11-10", n: 6 },    // Tue last week
  { kind: "join", day: "2026-11-12", n: 9 },    // Thu last week: after the same span
  { kind: "join", day: "2026-11-16", n: 7 },    // Mon this week
  { kind: "join", day: "2026-11-17", n: 8 },    // Tue this week (cutoff)
  { kind: "start", day: "2026-11-16", n: 2 },
];

test("this week so far against the same days of last week", () => {
  const w = weekToDate(wk, "2026-11-17");
  assert.deepEqual(w.now, { from: "2026-11-16", to: "2026-11-17" });
  assert.deepEqual(w.prev, { from: "2026-11-09", to: "2026-11-10" });
  assert.deepEqual(w.n.join, { now: 15, prev: 10 });
  assert.deepEqual(w.n.start, { now: 2, prev: 0 });
  assert.deepEqual(w.n.complete, { now: 0, prev: 0 });
});

test("weeks from the campaign week to the cutoff, the last one marked partial", () => {
  const ws = weeksSince(wk, "2026-10-28", "2026-11-17");
  assert.deepEqual(ws.map((w) => w.week), ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16"]);
  assert.deepEqual(ws.map((w) => w.join), [50, 0, 19, 15]);
  assert.deepEqual(ws.map((w) => w.days), [7, 7, 7, 2]);
});
