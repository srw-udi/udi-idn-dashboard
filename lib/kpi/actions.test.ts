// Next actions come from the loss ranking (Data Labs §6 Layer A), never a fixed list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextActions, lastDays } from "./actions";
import { combine, rankIssues } from "./combine";
import { LEGACY } from "./legacy";
import { DATALABS_RUN } from "./datalabs";

const c = combine({ ...DATALABS_RUN.quality.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);

test("one action per ranked loss, in ranking order, top two High", () => {
  const a = nextActions(rankIssues(c));
  assert.deepEqual(a.map((x) => [x.id, x.priority]), [["start", "High"], ["mid", "High"], ["out", "Medium"], ["s1", "Medium"]]);
  assert.equal(a[0].n, 3329);
});

test("each loss has an owner from the IDN team", () => {
  const owners = Object.fromEntries(nextActions(rankIssues(c)).map((x) => [x.id, x.owner]));
  assert.deepEqual(owners, { start: "dinda", s1: "kusuma", mid: "kusuma", out: "sandy" });
});

test("a loss under 1% of its base is not an action", () => {
  const tiny = rankIssues(combine({ ...DATALABS_RUN.quality.launchpad, starters: 8008, validCompleters: 458 }, LEGACY.quality));
  // S = 8,008 + 2,705 + 9 = 10,722 of 10,732: 10 not started (0.1%)
  assert.equal(nextActions(tiny).some((x) => x.id === "start"), false);
});

test("last 7 days of a daily series, for the card deltas", () => {
  const rows = [
    { kind: "join" as const, day: "2026-11-01", n: 5 },
    { kind: "join" as const, day: "2026-11-02", n: 7 },
    { kind: "join" as const, day: "2026-11-08", n: 3 },
    { kind: "start" as const, day: "2026-11-08", n: 4 },
  ];
  assert.equal(lastDays(rows, "join", "2026-11-08", 7), 10);   // 2–8 Nov
  assert.equal(lastDays(rows, "start", "2026-11-08", 7), 4);
  assert.equal(lastDays(null, "join", "2026-11-08", 7), null);
});
