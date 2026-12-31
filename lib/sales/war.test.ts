import { test } from "node:test";
import assert from "node:assert/strict";
import type { BoardLead } from "./board";
import { SOON_DAYS, doFirst, warRoom } from "./war";

const T = "2026-12-31";
const lead = (o: Partial<BoardLead>): BoardLead => ({ id: "x", org: "X", project: "", pipeline: "clients", statusId: "meeting", pillar: "", industry: "", leadType: "", krw: null, local: null, winRate: null,
  closeOn: null, endOn: null, createdOn: "2026-10-01", followUpOn: null, nextStep: "", picName: "", picEmail: "", last: null, ...o });
const far = (p: { x: number; y: number }) => Math.hypot(p.x - 50, p.y - 50);

test("closest to a deal first: win rate, then potential revenue, no win rate last; only active leads", () => {
  const w = warRoom([lead({ id: "none", krw: 900 }), lead({ id: "small", winRate: 40, krw: 10 }), lead({ id: "big", winRate: 40, krw: 100 }), lead({ id: "top", winRate: 70 }), lead({ id: "won", statusId: "won", winRate: 100 }), lead({ id: "new", statusId: "prospect", winRate: 90 })], T);
  assert.deepEqual(w.map((l) => l.id), ["top", "big", "small", "none"]);
});

test("the higher the win rate, the nearer to the middle; without one, on the outer edge", () => {
  const [a, b, c, d] = warRoom([lead({ winRate: 90 }), lead({ winRate: 50 }), lead({ winRate: 0 }), lead({})], T).map(far);
  assert.ok(a < b && b < c && c < d && d <= 50);
});

test("hot follows the one rule for hot; a high win rate at first contact is not hot yet", () => {
  const w = warRoom([lead({ id: "a", winRate: 70, statusId: "contacted" }), lead({ id: "b", winRate: 40, statusId: "proposal" })], T);
  assert.deepEqual(w.map((l) => [l.id, l.hot]), [["a", false], ["b", true]]);
});

test("late counts the days since the follow-up date; today is not late", () => {
  const w = warRoom([lead({ id: "a", winRate: 3, followUpOn: "2026-12-21" }), lead({ id: "b", winRate: 2, followUpOn: T }), lead({ id: "c", winRate: 1 })], T);
  assert.deepEqual(w.map((l) => l.lateDays), [10, 0, 0]);
});

test("closing soon: from today up to 14 days ahead, and a closing date that passed", () => {
  assert.equal(SOON_DAYS, 14);
  const w = warRoom(["2026-12-30", T, "2027-01-14", "2027-01-15", null].map((closeOn, i) => lead({ winRate: 9 - i, closeOn })), T);
  assert.deepEqual(w.map((l) => l.soon), [true, true, true, false, false]);
});

test("dots do not cover each other, also with 20 leads at the same win rate, and stay on the radar", () => {
  for (const winRate of [10, null]) {
    const w = warRoom(Array.from({ length: 20 }, (_, i) => lead({ id: String(i), org: String(i), winRate, krw: 100 })), T);
    for (const a of w) {
      assert.ok(far(a) + a.size / 2 <= 50, "inside");
      for (const b of w) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.size * 0.9, "apart");
    }
  }
});

test("a larger budget is a larger dot; no budget is the smallest; the same leads give the same picture", () => {
  const l = [lead({ id: "a", winRate: 30, krw: 100 }), lead({ id: "b", winRate: 20, krw: 25 }), lead({ id: "c", winRate: 10 })];
  const w = warRoom(l, T);
  assert.ok(w[0].size > w[1].size && w[1].size > w[2].size);
  assert.deepEqual(w, warRoom([...l].reverse(), T));
});

test("what to do first: hot and late, then closing and late, closing, then late by potential revenue; calm leads are left out", () => {
  const late = "2026-12-01", soon = "2027-01-05";
  const w = warRoom([lead({ id: "calm", winRate: 90, statusId: "contacted" }), lead({ id: "small", winRate: 10, krw: 10, followUpOn: late }), lead({ id: "big", winRate: 10, krw: 900, followUpOn: late }),
    lead({ id: "soon", winRate: 5, closeOn: soon }), lead({ id: "both", winRate: 5, closeOn: soon, followUpOn: late }), lead({ id: "hot", winRate: 40, followUpOn: late })], T);
  assert.deepEqual(doFirst(w).map((l) => l.id), ["hot", "both", "soon", "big", "small"]);
});
