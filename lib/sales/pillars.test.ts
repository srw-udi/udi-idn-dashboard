import { test } from "node:test";
import assert from "node:assert/strict";
import type { BoardLead } from "./board";
import { pillarBoard } from "./pillars";

const lead = (o: Partial<BoardLead>): BoardLead => ({ id: "x", org: "X", project: "", pipeline: "clients", statusId: "meeting", pillar: "", industry: "", leadType: "", krw: null, local: null, winRate: null,
  closeOn: null, endOn: null, createdOn: "2026-10-01", followUpOn: null, nextStep: "", picName: "", picEmail: "", last: null, ...o });

test("active leads by pillar, all three always there; the rest is untagged, never guessed", () => {
  const b = pillarBoard([lead({ id: "a", pillar: "learn", krw: 100, winRate: 10 }), lead({ id: "b", pillar: "learn", krw: 100, winRate: 50 }), lead({ id: "c", pillar: "connect" }), lead({ id: "d" }), lead({ id: "e", pillar: "old" }), lead({ id: "won", pillar: "build", statusId: "won" })], 0.1);
  assert.deepEqual(b.pillars.map((p) => [p.id, p.leads.map((l) => l.id), p.potential, p.potentialIdr]), [["learn", ["b", "a"], 60, 600], ["build", [], 0, 0], ["connect", ["c"], 0, 0]]);
  assert.deepEqual(b.untagged.map((l) => l.id), ["d", "e"]);
});
