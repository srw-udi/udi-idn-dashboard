import { test } from "node:test";
import assert from "node:assert/strict";
import type { BoardLead } from "./board";
import { homeNumbers, horizon, hotLeads } from "./home";

const T = "2026-12-29";
const lead = (o: Partial<BoardLead>): BoardLead => ({ id: "x", org: "X", project: "", pipeline: "clients", statusId: "meeting", pillar: "", industry: "", leadType: "", krw: null, local: null, winRate: null,
  closeOn: null, endOn: null, createdOn: "2026-10-01", followUpOn: null, nextStep: "", picName: "", picEmail: "", last: null, ...o });

test("potential revenue is value × win rate of the active leads; a missing value is not zero won", () => {
  const n = homeNumbers([lead({ krw: 100, winRate: 50 }), lead({ krw: 40 }), lead({ winRate: 90 }), lead({ statusId: "won", krw: 999, winRate: 100 }), lead({ statusId: "nurture", krw: 999, winRate: 50 })], T);
  assert.deepEqual([n.potential, n.total, n.active, n.withBudget, n.counted], [50, 140, 3, 2, 1]);
});

test("time to close needs five deals won in the last 12 months", () => {
  const won = (endOn: string) => lead({ statusId: "won", createdOn: "2026-11-01", endOn });
  const four = Array.from({ length: 4 }, () => won("2026-11-11"));
  assert.equal(homeNumbers([...four, lead({ statusId: "won", createdOn: "2025-01-01", endOn: "2025-02-01" })], T).closeDays, null);
  assert.equal(homeNumbers([...four, won("2026-11-21")], T).closeDays, 12);
});

test("hot leads: largest potential first, without a budget last", () => {
  const l = [lead({ id: "a", winRate: 60 }), lead({ id: "b", krw: 10, winRate: 40 }), lead({ id: "c", krw: 100, winRate: 40 }), lead({ id: "d", krw: 900, winRate: 39 }), lead({ id: "e", krw: 900, winRate: 80, statusId: "contacted" })];
  assert.deepEqual(hotLeads(l).map((x) => x.id), ["c", "b", "a"]);
});

test("the horizon: this month and two more across the new year, later, no date; a passed date is late in this month", () => {
  const h = horizon([lead({ id: "late", closeOn: "2026-11-30", krw: 50, winRate: 10 }), lead({ id: "feb", closeOn: "2027-02-01", krw: 200, winRate: 50 }), lead({ id: "mar", closeOn: "2027-03-01" }), lead({ id: "none" }), lead({ id: "won", statusId: "won", closeOn: "2027-01-02" })], T);
  assert.deepEqual(h.map((c) => [c.id, c.leads.map((l) => l.id)]), [["2026-12", ["late"]], ["2027-01", []], ["2027-02", ["feb"]], ["later", ["mar"]], ["nodate", ["none"]]]);
  assert.equal(h[0].leads[0].late, true);
  assert.deepEqual([h[0].leads[0].width, h[2].leads[0].width, h[3].leads[0].width, h[2].potential], [25, 100, 0, 100]);
});

test("rupiah next to the won: typed amounts as typed, the rest at the rate, and the won stays the same", () => {
  const l = [lead({ id: "typed", krw: 1000, local: 10_000, winRate: 50 }), lead({ id: "won", krw: 800, winRate: 25 }), lead({ id: "none", winRate: 90 })];
  const n = homeNumbers(l, T, 0.08);
  assert.deepEqual([n.totalIdr, n.potentialIdr, n.total, n.potential], [20_000, 7_500, 1800, 700]);
  assert.equal(horizon(l, T, 0.08).at(-1)!.potentialIdr, 7_500);
});
