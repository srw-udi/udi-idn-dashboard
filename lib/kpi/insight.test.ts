import { test } from "node:test";
import assert from "node:assert/strict";
import { biggestMove, lastTwoFull } from "./insight";

test("the biggest move is the largest relative change, ignoring flat ones", () => {
  const n = { join: { now: 52, prev: 17 }, start: { now: 6, prev: 9 }, complete: { now: 8, prev: 17 } };
  assert.equal(biggestMove(n), "join");                                   // +206% beats −53%
  assert.equal(biggestMove({ ...n, join: { now: 17, prev: 17 } }), "complete");
  assert.equal(biggestMove({ join: { now: 1, prev: 1 }, start: { now: 0, prev: 0 }, complete: { now: 2, prev: 2 } }), null);
});

test("the last two finished weeks, skipping the one still running", () => {
  const w = (week: string, days: number) => ({ week, days, join: 0, start: 0, complete: 0 });
  assert.deepEqual(lastTwoFull([w("2026-11-02", 7), w("2026-11-09", 7), w("2026-11-16", 3)]).map((x) => x.week), ["2026-11-09", "2026-11-02"]);
  assert.equal(lastTwoFull([w("2026-11-16", 3)]).length, 0);
});
