import { test } from "node:test";
import assert from "node:assert/strict";
import { byDeadline, deadlineCounts, deadlineOf, inDeadline } from "./deadline";
import { parseListQuery, listHref } from "./list";

const today = "2026-12-31";
const lead = (id: string, followUpOn: string | null, statusId = "meeting") => ({ id, org: id, statusId, followUpOn });

test("yesterday is overdue, today is today, tomorrow to seven days ahead is the next 7 days", () => {
  assert.equal(deadlineOf(lead("a", "2026-12-30"), today), "overdue");
  assert.equal(deadlineOf(lead("a", "2026-12-31"), today), "today");
  assert.equal(deadlineOf(lead("a", "2027-01-01"), today), "next7");
  assert.equal(deadlineOf(lead("a", "2027-01-07"), today), "next7");
  assert.equal(deadlineOf(lead("a", "2027-01-08"), today), "later");
  assert.equal(deadlineOf(lead("a", null), today), "none");
});

test("won, lost and dropped leads are never due; nurture still is", () => {
  for (const s of ["won", "lose", "drop"]) {
    assert.equal(deadlineOf(lead("a", "2026-12-30", s), today), "closed");
    assert.equal(deadlineOf(lead("a", null, s), today), "none");
  }
  assert.equal(deadlineOf(lead("a", "2026-12-15", "nurture"), today), "overdue");
});

test("the counts: every lead in all, closed ones in none of the dated filters", () => {
  const rows = [lead("a", "2026-12-28"), lead("b", today), lead("c", "2027-01-02"), lead("d", null), lead("e", "2026-12-01", "won"), lead("f", null, "drop"), lead("g", "2027-03-01")];
  assert.deepEqual(deadlineCounts(rows, today), { "": 7, overdue: 1, today: 1, next7: 1, none: 2 });
  for (const f of ["", "overdue", "today", "next7", "none"] as const) assert.equal(rows.filter((r) => inDeadline(r, f, today)).length, deadlineCounts(rows, today)[f]);
});

test("the longest overdue first, closed leads after the open ones, no deadline last", () => {
  const rows = [lead("none"  , null), lead("won", "2026-01-01", "won"), lead("later", "2027-03-01"), lead("b", "2026-12-28"), lead("a", "2026-12-28"), lead("old", "2026-11-24")];
  assert.deepEqual(byDeadline(rows).map((r) => r.id), ["old", "a", "b", "later", "won", "none"]);
});

test("the deadline filter is in the URL and keeps the search, the status and the list", () => {
  const q = parseListQuery({ view: "pool", p: "rfps", q: "bank", status: "meeting", deadline: "overdue" });
  assert.equal(q.deadline, "overdue");
  assert.equal(listHref(q, {}), "?view=pool&p=rfps&q=bank&status=meeting&deadline=overdue");
  assert.equal(parseListQuery({ deadline: "x" }).deadline, "");
});

test("Accounts opens on every lead, the longest overdue first", () => {
  const q = parseListQuery({ view: "pool" });
  assert.deepEqual([q.pipeline, q.sort, q.status, q.deadline], ["all", "deadline", "", ""]);
  assert.equal(listHref(q, { pipeline: "clients" }), "?view=pool&p=clients");
});
