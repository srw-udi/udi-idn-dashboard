import { test } from "node:test";
import assert from "node:assert/strict";
import { dueGroup, followGroups, isQuiet, nextDue, parseUpdate, type BoardLead } from "./board";

const today = "2026-12-28";   // a Monday
export const lead = (o: Partial<BoardLead>): BoardLead => ({
  id: "x", org: "Acme", project: "", pipeline: "clients", statusId: "meeting", pillar: "", industry: "", leadType: "", krw: null, local: null, winRate: null,
  closeOn: null, endOn: null, createdOn: "2026-12-01", followUpOn: null, nextStep: "", picName: "", picEmail: "", last: null, ...o,
});

test("follow-ups fall under overdue, today, this week, next week, later or no date", () => {
  const g = (d: string | null) => dueGroup(d, today);
  assert.deepEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2027-01-03", "2027-01-04", "2027-01-10", "2027-01-11", null].map(g),
    ["overdue", "today", "week", "week", "next", "next", "later", "nodate"]);
});
test("groups keep their order, soonest first, empty ones left out; no date is only counted", () => {
  const ls = [lead({ id: "a", followUpOn: "2027-01-05" }), lead({ id: "b", followUpOn: "2026-12-23" }), lead({ id: "c", followUpOn: "2026-12-20" }), lead({ id: "d" })];
  const r = followGroups(ls, today);
  assert.deepEqual(r.groups.map((g) => [g.id, g.leads.map((l) => l.id)]), [["overdue", ["c", "b"]], ["next", ["a"]]]);
  assert.equal(r.noDate, 1);
});
test("no update in 14 days: the last update counts, or the day the lead came in; only active leads", () => {
  const up = (onDay: string) => ({ onDay, channel: "call", text: "x" });
  assert.equal(isQuiet(lead({ last: up("2026-12-15") }), today), false);   // 13 days
  assert.equal(isQuiet(lead({ last: up("2026-12-14") }), today), true);    // 14 days
  assert.equal(isQuiet(lead({ createdOn: "2026-12-20" }), today), false);
  assert.equal(isQuiet(lead({ createdOn: "2026-12-01" }), today), true);
  assert.equal(isQuiet(lead({ statusId: "nurture" }), today), false);
});
test("the next follow-up after today", () => {
  assert.equal(nextDue([lead({ followUpOn: "2027-01-05" }), lead({ followUpOn: "2026-12-30" }), lead({ followUpOn: today })], today), "2026-12-30");
  assert.equal(nextDue([], today), null);
});
test("an update needs what happened; the date moves off the weekend; an empty win rate leaves it alone", () => {
  const ok = parseUpdate({ text: " HR agreed ", nextStep: "Send scope", nextOn: "2027-01-02", winRate: "50%", channel: "call" }, today, false);
  assert.deepEqual(ok, { ok: true, update: { text: "HR agreed", nextStep: "Send scope", nextOn: "2027-01-04", winRate: 50, channel: "call" } });
  const bare = parseUpdate({ text: "x" }, today, false);
  assert.ok(bare.ok && bare.update.winRate === null && bare.update.nextOn === null && bare.update.channel === "");
  assert.deepEqual(parseUpdate({ text: "", nextOn: "2026-12-01", winRate: "120", channel: "fax" }, today, false), { ok: false, errors: ["text", "nextOn", "winRate"] });
});
