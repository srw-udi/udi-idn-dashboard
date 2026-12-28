import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GLOBAL_HEADERS, globalMetrics, globalRow, krwOf, leadSales, matchGlobalRows, parseGlobalSheet, parseIdr, parseRate, parseWinRate,
  type GlobalDeal,
} from "./global";

const c = (text: string, link?: string) => ({ text, link });
const row = (...v: (string | { text: string; link?: string })[]) => v.map((x) => (typeof x === "string" ? c(x) : x));

test("budget in rupiah: plain or with Rp, dots or commas as thousands", () => {
  assert.equal(parseIdr("24.500.000"), 24500000);
  assert.equal(parseIdr("Rp 24,500,000"), 24500000);
  assert.equal(parseIdr("1500000000"), 1500000000);
  assert.equal(parseIdr(""), null);
  assert.equal(parseIdr("about 20 jt"), undefined);            // not a number: refused, not guessed
});

test("the exchange rate: a positive number, with comma or dot", () => {
  assert.equal(parseRate("0.079"), 0.079);
  assert.equal(parseRate("0,085"), 0.085);
  assert.equal(parseRate("0"), null);
  assert.equal(parseRate("abc"), null);
});

test("win rate in percent; the sheet's 0–1 values and '70%' are read too", () => {
  assert.equal(parseWinRate("70"), 70);
  assert.equal(parseWinRate("70%"), 70);
  assert.equal(parseWinRate("0.7"), 70);
  assert.equal(parseWinRate("1"), 100);                        // the sheet writes 1 for 100 %
  assert.equal(parseWinRate(""), null);
  assert.equal(parseWinRate("150"), undefined);
});

test("KRW: typed by hand wins, else rupiah × the rate; Lead sales = KRW × win rate", () => {
  assert.equal(krwOf({ budgetLocal: 24500000, budgetKrw: null }, 0.079), 1935500);
  assert.equal(krwOf({ budgetLocal: 24500000, budgetKrw: 2000000 }, 0.079), 2000000);
  assert.equal(krwOf({ budgetLocal: 24500000, budgetKrw: null }, null), null);   // no rate yet
  assert.equal(krwOf({ budgetLocal: null, budgetKrw: null }, 0.079), null);
  assert.equal(leadSales(1935500, 100), 1935500);
  assert.equal(leadSales(1000000, 25), 250000);
  assert.equal(leadSales(null, 50), null);
});

const deal = (over: Partial<GlobalDeal>): GlobalDeal => ({
  statusId: "contacted", peakRank: 1, budgetLocal: null, budgetKrw: null, winRate: null, followUpOn: null, ...over,
});

test("HQ metrics: Contacted / Leads by the highest stage reached, Converted = wins, pipeline weighted by win rate", () => {
  const m = globalMetrics([
    deal({ statusId: "contacted", peakRank: 1, budgetLocal: 100_000_000, winRate: 10, followUpOn: "2026-11-20" }),
    deal({ statusId: "meeting", peakRank: 2, budgetLocal: 200_000_000, winRate: null, followUpOn: "2026-12-01" }),   // no win rate: stage weight 10 %
    deal({ statusId: "drop", peakRank: 2, budgetLocal: 50_000_000, followUpOn: "2026-11-01" }),                     // was a Lead, now dropped
    deal({ statusId: "won", peakRank: 4, budgetLocal: 300_000_000, winRate: 100 }),
    deal({ statusId: "nurture", peakRank: 1, budgetLocal: 10_000_000, winRate: 50 }),
  ], 0.1, "2026-11-25");
  assert.deepEqual(m.counts, { contacted: 5, leads: 3, converted: 1 });
  assert.equal(m.convertedKrw, 30_000_000);
  assert.equal(m.pipelineKrw, 100_000_000 * 0.1 * 0.10 + 200_000_000 * 0.1 * 0.10);  // open stages only; nurture and dropped left out
  assert.equal(m.overdue, 1);                                    // the contacted deal; dropped deals need no follow-up
  assert.equal(m.missingBudget, 0);
  assert.equal(globalMetrics([deal({})], 0.1, "2026-11-25").missingBudget, 1);
});

test("an export row follows HQ's columns, win rate as 0–1 like the sheet", () => {
  assert.equal(GLOBAL_HEADERS.length, 22);
  assert.equal(GLOBAL_HEADERS[13], "Budget Size (Excluding VAT, KRW)");
  const r = globalRow({
    org: "Acme", statusId: "won", creatorName: "Kusuma", creatorCell: "Glocal", clientType: "Enterprise", country: "Indonesia",
    contactName: "Budi", contactDept: "HR", contactRole: "Head", contactEmail: "b@a.test", contactWa: "0812",
    referralSource: "Other", leadChannel: "Connection", projectName: "AI Clinic", budgetLocal: 24500000, budgetKrw: null,
    winRate: 100, followUpOn: null, endOn: "2026-12-31", leadCreatedOn: "2026-06-18", slackLink: "https://x.slack.com/a",
  }, 0.079);
  assert.deepEqual(r, ["Kusuma", "Glocal", "Acme", "Enterprise", "Indonesia", "Budi", "HR", "Head", "b@a.test", "0812", "Other", "Connection",
    "AI Clinic", 1935500, 24500000, "03_Win (Contract)", 1, "", "2026-12-31", 1935500, "2026-06-18", "https://x.slack.com/a"]);
});

const sheet = { name: "indonesia", rows: [
  row("Creator Name", "Creator's Cell (Department)", "Client Company Name", "Client Type", "Client's Country", "Client Contact Name",
    "Client Contact's Department", "Client Contact's Job Position", "Client Contact's Email", "Client Contact's Phone Number",
    "Referral Source for Underdogs", "how the lead found out", "Project Name", "Budget Size (Excluding VAT, KRW)", "Budget Size (Local Currency)",
    "Status", "Expected\nWin rate(%)", "Expected Follow-up Date", "End Date", "Lead\nsales", "Lead Created Date", "slack link"),
  row("Kusuma", "Glocal", "Sinar Mas Land", "Enterprise", "Indonesia", "Nama", "D-HUB", "Head", "email", "0", "Other", "Connection",
    "project name", "1935500", "", "03_Win (Contract)", "1", "-", "", "1935500", "2026-06-18", c("link", "https://x.slack.com/archives/A")),
  row("Dinda", "", "  sinar mas LAND ", "Enterprise", "", "", "", "", "", "", "", "", "Second project", "", "Rp 50.000.000", "01_SQL (meeting)", "0.3"),
  row("Dinda", "", "New Co", "", "", "", "", "", "", "", "", "", "", "", "", "00_MQL (contact)"),
  row(""),
] };

test("the Global sheet is read by header names; placeholders ('Nama', 'email', '0', '-') are empty", () => {
  const rows = parseGlobalSheet([sheet]);
  assert.equal(rows.length, 3);
  const r = rows[0];
  assert.deepEqual([r.row, r.org, r.statusId, r.winRate, r.budgetKrw, r.budgetLocal, r.followUpOn, r.leadCreatedOn, r.slackLink, r.contactName, r.contactEmail, r.contactWa],
    [2, "Sinar Mas Land", "won", 100, 1935500, null, null, "2026-06-18", "https://x.slack.com/archives/A", "", "", ""]);
  assert.deepEqual([rows[1].budgetLocal, rows[1].winRate, rows[1].statusId], [50_000_000, 30, "meeting"]);
});

test("matching to the pool by company name; unknown companies become new deals, flagged", () => {
  const rows = parseGlobalSheet([sheet]);
  const pool = [{ id: "d1", org: "Sinar Mas Land" }, { id: "d2", org: "Other Org" }];
  const m = matchGlobalRows(rows, pool);
  assert.deepEqual(m.matched.map((x) => [x.dealId, x.row.row]), [["d1", 2]]);
  assert.deepEqual(m.repeated.map((x) => [x.sameAs, x.row.row]), [["d1", 3]]);     // a second row for the same company: a second project, added as its own deal
  assert.deepEqual(m.unmatched.map((x) => x.org), ["New Co"]);
});

test("the Global import plan: fill the matched deals, add second projects and companies missing from the pool", async () => {
  const { planGlobalImport } = await import("./global");
  const rows = parseGlobalSheet([sheet]);
  const pool = [
    { id: "d1", org: "Sinar Mas Land", statusId: "meeting", peakRank: 2, contactName: "Budi", contactRole: "", contactEmail: "", contactWa: "0811" },
    { id: "d2", org: "Other Org", statusId: "prospect", peakRank: 0, contactName: "", contactRole: "", contactEmail: "", contactWa: "" },
  ];
  const plan = planGlobalImport(rows, pool);
  assert.equal(plan.updates.length, 1);
  const u = plan.updates[0];
  assert.deepEqual([u.dealId, u.fromStatus, u.toStatus, u.peakRank], ["d1", "meeting", "won", 4]);
  assert.equal(u.data.projectName, undefined);                   // "project name" is the template's placeholder
  assert.equal(u.data.budgetKrw, 1935500);
  assert.equal(u.data.contactName, undefined);                   // the pool's contact is kept; the sheet's placeholder is ignored
  assert.equal(u.data.contactRole, "Head");                     // empty in the pool: taken from the sheet
  assert.deepEqual(plan.creates.map((c) => [c.org, c.reason, c.statusId, c.peakRank]), [
    ["Sinar Mas Land", "second_project", "meeting", 2],
    ["New Co", "not_in_pool", "contacted", 1],
  ]);
  assert.deepEqual(plan.statusChanges, [{ from: "meeting", to: "won", n: 1 }]);
});
