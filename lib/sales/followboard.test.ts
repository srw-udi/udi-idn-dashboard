import { test } from "node:test";
import assert from "node:assert/strict";
import { followBoard } from "./followboard";
import type { BoardLead } from "./board";

const TODAY = "2026-12-29";   // a Tuesday
const lead = (o: Partial<BoardLead>): BoardLead => ({
  id: "x", org: "Org", project: "", pipeline: "clients", statusId: "meeting", pillar: "", industry: "", leadType: "", krw: null, local: null, winRate: null,
  closeOn: null, endOn: null, createdOn: "2026-12-01", followUpOn: null, nextStep: "", picName: "", picEmail: "", last: null, ...o,
});

test("things to follow up: everything with a date, and active leads without one", () => {
  const b = followBoard([
    lead({ id: "late", followUpOn: "2026-12-24", picName: "Dinda" }), lead({ id: "today", followUpOn: TODAY, picName: "Dinda" }),
    lead({ id: "week", followUpOn: "2026-12-31" }), lead({ id: "next", followUpOn: "2027-01-05" }), lead({ id: "later", followUpOn: "2027-03-01" }),
    lead({ id: "none" }), lead({ id: "won", statusId: "won", followUpOn: "2026-12-30" }), lead({ id: "cold", statusId: "prospect" }),
    lead({ id: "warm", statusId: "prospect", followUpOn: "2027-02-01" }),
  ], TODAY);
  assert.deepEqual(b.columns.map((c) => [c.id, c.leads.map((l) => l.id)]), [
    ["overdue", ["late"]], ["today", ["today"]], ["week", ["week"]], ["later", ["next", "warm", "later"]], ["nodate", ["none"]],
  ]);
  assert.equal(b.total, 7);
  assert.equal(b.noPic, 5);
  assert.deepEqual(b.urgent.map((l) => l.id), ["late", "today", "week"]);
});

test("who has to follow up: the most overdue first, nobody filled in last", () => {
  const b = followBoard([
    lead({ id: "1", picName: "Kusuma", followUpOn: "2027-01-20" }), lead({ id: "2", picName: "Kusuma", followUpOn: "2027-01-21" }),
    lead({ id: "3", picName: "Dinda", followUpOn: "2026-12-20" }), lead({ id: "4" }), lead({ id: "5" }), lead({ id: "6", followUpOn: "2026-12-01" }),
  ], TODAY);
  assert.deepEqual(b.people, [{ name: "Dinda", n: 1, late: 1 }, { name: "Kusuma", n: 2, late: 0 }, { name: "", n: 3, late: 1 }]);
});

test("do first: only what is overdue or due today, the longest wait first, three at most", () => {
  const b = followBoard([
    lead({ id: "week", followUpOn: "2026-12-31" }), lead({ id: "today", followUpOn: TODAY }), lead({ id: "late", followUpOn: "2026-12-20" }),
    lead({ id: "later", followUpOn: "2026-11-25" }), lead({ id: "none" }),
  ], TODAY);
  assert.deepEqual(b.first.map((l) => l.id), ["later", "late", "today"]);
  assert.deepEqual(followBoard([lead({ id: "week", followUpOn: "2026-12-31" })], TODAY).first, []);
});

test("ready: has both a PIC and a date", () => {
  const b = followBoard([lead({ id: "1", picName: "Dinda", followUpOn: TODAY }), lead({ id: "2", picName: "Dinda" }), lead({ id: "3", followUpOn: TODAY })], TODAY);
  assert.equal(b.ready, 1);
});

test("nothing to follow up: every column stays, empty", () => {
  const b = followBoard([], TODAY);
  assert.equal(b.total, 0);
  assert.equal(b.columns.length, 5);
  assert.deepEqual(b.people, []);
});
