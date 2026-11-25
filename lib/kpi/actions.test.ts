// Next actions come from the loss ranking (Data Labs §6 Layer A), never a fixed list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMPAIGN_START, actionScopes, linkScopes, nextActions, lastDays, sinceDay } from "./actions";
import { combine, rankIssues } from "./combine";
import { LEGACY } from "./legacy";
import { DATALABS_RUN } from "./datalabs";

const c = combine({ ...DATALABS_RUN.quality.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);

test("one action per ranked loss, in ranking order, top two High", () => {
  const a = nextActions(rankIssues(c));
  assert.deepEqual(a.map((x) => [x.id, x.priority]), [["start", "High"], ["out", "High"], ["mid", "Medium"], ["s1", "Medium"]]);
  assert.equal(a[0].n, 3542);
});

test("each loss has an owner from the IDN team", () => {
  const owners = Object.fromEntries(nextActions(rankIssues(c)).map((x) => [x.id, x.owner]));
  assert.deepEqual(owners, { start: "dinda", s1: "kusuma", mid: "kusuma", out: "sandy" });
});

test("a loss under 1% of its base is not an action", () => {
  const tiny = rankIssues(combine({ ...DATALABS_RUN.quality.launchpad, starters: 8300, validCompleters: 458 }, LEGACY.quality));
  // S = 8,300 + 2,714 = 11,014 of 11,056: 42 not started (0.4%)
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

test("people since a start day, for the internship campaign headline", () => {
  const rows = [
    { kind: "join" as const, day: "2026-10-27", n: 9 },
    { kind: "join" as const, day: "2026-10-28", n: 5 },
    { kind: "join" as const, day: "2026-11-08", n: 3 },
    { kind: "join" as const, day: "2026-11-09", n: 2 },   // after the cutoff
  ];
  assert.equal(sinceDay(rows, "join", "2026-10-28", "2026-11-08"), 8);
  assert.equal(sinceDay(rows, "start", "2026-10-28", "2026-11-08"), 0);
  assert.equal(sinceDay(null, "join", "2026-10-28", "2026-11-08"), null);
});

test("both scopes from one run: all time, and the campaign only when the sign-up days add up", () => {
  const q = DATALABS_RUN.quality;
  const none = actionScopes(q, null);
  assert.deepEqual(none.all.actions.map((a) => a.id), nextActions(rankIssues(c)).map((a) => a.id));
  assert.equal(none.camp, null);

  const lp = q.launchpad;
  const days = [
    { day: "2026-10-01", signups: lp.signups - 100, starters: lp.starters - 50, reachedS2: lp.reachedS2 - 30, finishers: lp.finishers - 20, completers: lp.completers - 10 },
    { day: CAMPAIGN_START, signups: 100, starters: 50, reachedS2: 30, finishers: 20, completers: 10 },
  ];
  const s = actionScopes(q, days);
  assert.equal(s.camp?.combined.signups.total, 100);
  assert.deepEqual(s.camp?.actions.map((a) => [a.id, a.n]), [["start", 50], ["s1", 20], ["mid", 10]]);
  assert.equal(actionScopes(q, [days[1]]).camp, null);   // does not add up to the funnel
});

test("each tracked campaign link gets its own next actions from its rows", () => {
  const days = [
    { day: "2026-10-28", campaignId: 14, signups: 83, starters: 28, reachedS2: 11, finishers: 7, completers: 6 },
    { day: "2026-11-20", campaignId: 19, signups: 11, starters: 5, reachedS2: 1, finishers: 0, completers: 0 },
    { day: "2026-11-20", campaignId: null, signups: 900, starters: 500, reachedS2: 300, finishers: 100, completers: 90 },
  ];
  const links = linkScopes(days, [{ ids: [14], code: "FRT-OCT-2026", label: "Future Ready" }, { ids: [19], code: "SQD-CHLG", label: null }]);
  assert.deepEqual(links.map((l) => l.code), ["FRT-OCT-2026", "SQD-CHLG"]);
  assert.deepEqual(links[0].scope.actions.map((a) => [a.id, a.n]), [["start", 55], ["s1", 17], ["mid", 4]]);
  assert.equal(links[0].scope.combined.signups.total, 83);
  assert.deepEqual(links[1].scope.actions.map((a) => [a.id, a.n]), [["start", 6], ["s1", 4], ["mid", 1]]);
  assert.deepEqual(linkScopes(null, [{ ids: [14], code: "FRT-OCT-2026", label: null }]), []);
});
