// Campaign links tracked on the Action AI page: the link numbers come from the
// Launchpad API, the learner funnel from the sign-up-day rows of the read-only count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_TRACKED, TRACKED_CAMPAIGNS, campaignFunnelTotals, launchpadApi, parseCampaignList, parseTrackedSetting, pickTracked, pickerOrder, sharedProgram, trackedCampaigns, groupByCode } from "./campaigns";
import { totalsSince, type CohortDay } from "./cohort";

const api = {
  data: [
    { id: 3, code: "IG-OCT", label: null, active: false, program: { id: 2, name: "Other" }, totals: { opens: 5, accounts: 1, joined: 1 } },
    { id: 19, code: "SQD-CHLG", label: "Action AI Squad Referral Challenge", active: true, program: { id: 8, name: "AI Literacy Track" }, totals: { opens: 99, accounts: 13, joined: 11 } },
    { id: 14, code: "FRT-OCT-2026", label: "Pre campaign - Future Ready Talent", active: true, program: { id: 8, name: "AI Literacy Track" }, totals: { opens: 274, accounts: 88, joined: 84 } },
  ],
};

test("the two campaigns tracked now, in this order", () => {
  assert.deepEqual(TRACKED_CAMPAIGNS, ["FRT-OCT-2026", "SQD-CHLG"]);
});

test("LAUNCHPAD_API_URL and LAUNCHPAD_API_KEY, both needed", () => {
  assert.deepEqual(launchpadApi({ LAUNCHPAD_API_URL: "https://actionai.act-preneur.ai/api/v1/", LAUNCHPAD_API_KEY: "udk_x" }), {
    url: "https://actionai.act-preneur.ai/api/v1", key: "udk_x",
  });
  assert.equal(launchpadApi({ LAUNCHPAD_API_KEY: "udk_x" }), null);
  assert.equal(launchpadApi({ LAUNCHPAD_API_URL: "https://x" }), null);
});

test("the API list keeps only well-formed links", () => {
  const list = parseCampaignList({ data: [...api.data, { id: "x", code: 1 }, null] });
  assert.equal(list?.length, 3);
  assert.deepEqual(list?.[1].totals, { opens: 99, accounts: 13, joined: 11 });
  assert.equal(parseCampaignList({ error: { code: "unauthorized", message: "no" } }), null);
  assert.equal(parseCampaignList(null), null);
});

test("tracked codes in the configured order; a code the API does not know comes back as missing", () => {
  const list = parseCampaignList(api)!;
  const t = trackedCampaigns(list, ["FRT-OCT-2026", "SQD-CHLG", "NOPE"]);
  assert.deepEqual(t.map((x) => [x.code, x.link?.id ?? null]), [["FRT-OCT-2026", 14], ["SQD-CHLG", 19], ["NOPE", null]]);
});

const day = (d: string, campaignId: number | null, signups: number, starters: number, completers = 0): CohortDay =>
  ({ day: d, campaignId, signups, starters, reachedS2: starters, finishers: completers, completers });

test("a campaign's funnel adds up its rows across sign-up days", () => {
  const rows = [day("2026-10-28", 14, 10, 6, 1), day("2026-10-28", null, 500, 300), day("2026-11-20", 14, 5, 2), day("2026-11-20", 19, 3, 1)];
  assert.deepEqual(campaignFunnelTotals(rows, 14), { signups: 15, starters: 8, reachedS2: 8, finishers: 1, completers: 1 });
  assert.deepEqual(campaignFunnelTotals(rows, 19), { signups: 3, starters: 1, reachedS2: 1, finishers: 0, completers: 0 });
  assert.deepEqual(campaignFunnelTotals(rows, 99), { signups: 0, starters: 0, reachedS2: 0, finishers: 0, completers: 0 });
});

test("rows split by campaign still add up to the same totals for the 28 Oct funnel", () => {
  const rows = [day("2026-10-28", 14, 10, 6), day("2026-10-28", null, 500, 300), day("2026-10-27", null, 7, 7)];
  assert.equal(totalsSince(rows, "2026-10-28").signups, 510);
});

test("the stored choice: never set = the two default links; an empty choice is kept empty", () => {
  assert.deepEqual(parseTrackedSetting(null), ["FRT-OCT-2026", "SQD-CHLG"]);
  assert.deepEqual(parseTrackedSetting('["SQD-CHLG"]'), ["SQD-CHLG"]);
  assert.deepEqual(parseTrackedSetting("[]"), []);
  assert.deepEqual(parseTrackedSetting("not json"), ["FRT-OCT-2026", "SQD-CHLG"]);
  assert.deepEqual(parseTrackedSetting('["A", 3, "A", " B "]'), ["A", "B"]);
});

test("an admin's ticks: only codes the API knows, once each, in the API's order, at most six", () => {
  const list = parseCampaignList(api)!;
  assert.deepEqual(pickTracked(["FRT-OCT-2026", "NOPE", "IG-OCT", "FRT-OCT-2026"], list), ["IG-OCT", "FRT-OCT-2026"]);
  const many = Array.from({ length: 9 }, (_, i) => ({ ...list[0], id: 100 + i, code: `C${i}` }));
  assert.equal(pickTracked(many.map((c) => c.code), many).length, MAX_TRACKED);
  assert.equal(MAX_TRACKED, 6);
});

test("the admin list: chosen links first, then by accounts, most first; ties by code", () => {
  const list = parseCampaignList({ data: [
    ...api.data,
    { id: 30, code: "DSC-SPECIAL", label: "DSC Kusuma", active: true, program: { id: 8, name: "AI Literacy Track" }, totals: { opens: 60, accounts: 45, joined: 40 } },
    { id: 31, code: "AAA", label: null, active: true, program: { id: 8, name: "AI Literacy Track" }, totals: { opens: 1, accounts: 1, joined: 1 } },
  ] })!;
  assert.deepEqual(pickerOrder(list, ["SQD-CHLG"]).map((c) => c.code), ["SQD-CHLG", "FRT-OCT-2026", "DSC-SPECIAL", "AAA", "IG-OCT"]);
});

test("one program for every link is named once instead of a column", () => {
  const list = parseCampaignList(api)!;
  assert.equal(sharedProgram(list.slice(1)), "AI Literacy Track");
  assert.equal(sharedProgram(list), null);   // IG-OCT is in another program
  assert.equal(sharedProgram([]), null);
});

test("one code = one campaign: links sharing a code (several programs) are added up", () => {
  const raw = parseCampaignList({ data: [
    ...api.data,
    { id: 20, code: "FRT-EMAIL", label: "Pre campaign - Future Ready Talent - Email Univ", active: false, program: { id: 8, name: "AI Literacy Track" }, totals: { opens: 10, accounts: 2, joined: 2 } },
    { id: 21, code: "FRT-EMAIL", label: "Ciputra FRT Email", active: true, program: { id: 12, name: "Action AI Startup University - Universitas Ciputra" }, totals: { opens: 5, accounts: 1, joined: 0 } },
  ] })!;
  const groups = groupByCode(raw);
  assert.equal(groups.length, 4);
  const frt = groups.find((g) => g.code === "FRT-EMAIL")!;
  assert.deepEqual(frt.ids, [20, 21]);
  assert.deepEqual(frt.totals, { opens: 15, accounts: 3, joined: 2 });
  assert.equal(frt.label, "Pre campaign - Future Ready Talent - Email Univ");
  assert.equal(frt.active, true);                                    // any link still on
  assert.deepEqual(frt.programs.map((p) => p.id), [8, 12]);
  assert.deepEqual(groups.find((g) => g.code === "SQD-CHLG")!.ids, [19]);
  assert.equal(sharedProgram(groups.filter((g) => g.code !== "IG-OCT")), null);   // FRT-EMAIL spans two programs
});

test("a campaign's funnel adds up the rows of all its links", () => {
  const rows = [day("2026-11-01", 20, 4, 2), day("2026-11-02", 21, 3, 1), day("2026-11-02", 14, 9, 9)];
  assert.deepEqual(campaignFunnelTotals(rows, [20, 21]), { signups: 7, starters: 3, reachedS2: 3, finishers: 0, completers: 0 });
});
