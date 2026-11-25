import { test } from "node:test";
import assert from "node:assert/strict";
import type { GlobalRow } from "./global";
import { CHECKS, CLIENT_TYPES, hqChecks, hqMetrics, missingFromHq, periodOf } from "./standard";

const row = (over: Omit<Partial<GlobalRow>, "raw"> & { raw?: Partial<GlobalRow["raw"]> } = {}): GlobalRow => {
  const { raw, ...rest } = over;
  return {
    row: 2, org: "Acme", statusId: "meeting", creatorName: "Kusuma", creatorCell: "Glocal", clientType: "Enterprise", country: "Indonesia",
    contactName: "", contactDept: "", contactRole: "", contactEmail: "", contactWa: "", referralSource: "", leadChannel: "", projectName: "AI Clinic",
    budgetLocal: 100_000_000, budgetKrw: 7_900_000, winRate: 10, followUpOn: "2026-12-01", endOn: null, leadCreatedOn: "2026-11-02",
    slackLink: "https://x.slack.com/a", ...rest,
    raw: { status: "01_SQL (meeting)", budgetKrw: "7,900,000", budgetLocal: "IDR 100,000,000", winRate: "0.1", followUpOn: "2026-12-01", endOn: "",
      leadCreatedOn: "2026-11-02", leadSales: "790,000", phoneError: false, ...raw },
  };
};
const today = "2026-11-25";

test("a clean row passes every check", () => {
  const r = hqChecks([row()], today);
  assert.deepEqual(Object.values(r.counts).filter((n) => n > 0), []);
  assert.equal(r.byOwner.length, 0);
  assert.equal(CHECKS.length, 10);
  assert.equal(CLIENT_TYPES.length, 8);
});

test("each standard check finds its rows, grouped by owner", () => {
  const rows = [
    row({ row: 3, raw: { status: "Negotiation" } }),                                                   // 1 invalid status
    row({ row: 4, org: "Telkom", budgetKrw: null, budgetLocal: null, raw: { budgetKrw: "0", leadSales: "0" } }), // 2 budget 0 at 01
    row({ row: 5, org: "Todak", statusId: "proposal", winRate: null, raw: { status: "02_opportunity (Proposal)", winRate: "", leadSales: "" } }), // 3 no win rate
    row({ row: 6, org: "Late Co", followUpOn: "2026-11-20", raw: { followUpOn: "2026-11-20" } }),     // 4 past F/U
    row({ row: 7, org: "No Slack", slackLink: "", creatorName: "Dinda" }),                              // 5 no slack link
    row({ row: 8, org: "Apiary", leadCreatedOn: "2027-06-10", raw: { leadCreatedOn: "2027-06-10" } }), // 6 future created date
    row({ row: 9, org: "Bad Date", statusId: "won", endOn: null, raw: { status: "03_Win (Contract)", endOn: "12/31/2026" } }), // 6 date format
    row({ row: 10, org: "Odd Type", clientType: "Corporate" }),                                         // 7 client type
    row({ row: 11, org: "AI Clinic Twin" }), row({ row: 12, org: "AI Clinic Twin" }),                   // 8 duplicate company + project
    row({ row: 13, org: "Math", raw: { leadSales: "999,999" } }),                                       // 9 lead sales ≠ KRW × win rate
    row({ row: 14, org: "ERIA", raw: { phoneError: true } }),                                            // 10 phone #ERROR!
    row({ row: 15, org: "Nurture", statusId: "nurture", budgetKrw: null, budgetLocal: null, winRate: null, followUpOn: null,
      raw: { status: "06_Long-term Nurture", budgetKrw: "", winRate: "", followUpOn: "-", leadSales: "" } }),  // exempt
  ];
  const r = hqChecks(rows, today);
  assert.deepEqual(r.counts, { status: 1, budget: 1, winRate: 1, followUp: 1, slack: 1, dates: 2, clientType: 1, company: 2, leadSales: 1, phone: 1 });
  assert.deepEqual(r.byOwner.map((o) => [o.owner, o.issues.length]), [["Kusuma", 11], ["Dinda", 1]]);
  assert.deepEqual(r.byOwner[1].issues[0], { check: "slack", org: "No Slack", row: 7, detail: "" });
});

test("metrics v0.4: leads by Lead Created Date, converted by End Date, pipeline = Σ lead sales at 00–02", () => {
  const rows = [
    row({ leadCreatedOn: "2026-11-24", statusId: "contacted", budgetKrw: 1_000_000, budgetLocal: null, winRate: 1 }),
    row({ leadCreatedOn: "2026-11-25", statusId: "proposal", budgetKrw: 2_000_000, budgetLocal: 25_000_000, winRate: 25 }),
    row({ leadCreatedOn: "2026-10-01", statusId: "won", endOn: "2026-11-26", budgetKrw: 5_000_000, budgetLocal: 60_000_000, winRate: 100 }),
    row({ leadCreatedOn: "2026-11-23", statusId: "drop", endOn: "2026-11-24", budgetKrw: 9_000_000, winRate: 0 }),
  ];
  const m = hqMetrics(rows, 40, periodOf("week", today, 2026), 0.079);
  assert.deepEqual([m.leads, m.converted, m.contacted], [3, 1, 40]);
  assert.equal(m.convertedKrw, 5_000_000);
  assert.equal(m.convertedLocal, 60_000_000);
  assert.equal(m.pipelineKrw, 1_000_000 * 0.01 + 2_000_000 * 0.25);  // open rows only, whatever their dates
  assert.equal(m.pipelineLocal, 25_000_000 * 0.25);
  assert.equal(m.leadRate, 3 / 40);
  assert.equal(m.conversionRate, 1 / 3);
});

test("periods: Monday–Sunday week, calendar month, target year", () => {
  assert.deepEqual(periodOf("week", "2026-11-25", 2026), { from: "2026-11-23", to: "2026-11-29" });
  assert.deepEqual(periodOf("month", "2026-11-25", 2026), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(periodOf("year", "2026-11-25", 2027), { from: "2027-01-01", to: "2027-12-31" });
});

test("outreach entries that ever replied but are not in HQ's tab", () => {
  const pool = [
    { org: "Acme", peakRank: 2 }, { org: "Beta", peakRank: 1 }, { org: "Gamma", peakRank: 0 },
    { org: "Delta", peakRank: 3 }, { org: "  beta  ", peakRank: 2 },
  ];
  assert.deepEqual(missingFromHq(pool, [row({ org: "ACME" })]).map((p) => p.org), ["Beta", "Delta"]);  // Delta replied, then dropped: still belongs in HQ's tab (as 05)
});
