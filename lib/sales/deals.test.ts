import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStatus, parseWorkbook, type Sheet } from "./parse";
import { EMPTY_GLOBAL, STATUSES, statusMappings, suggestStatus, planImport, parseDealForm, parseLinks, formatLinks, changedFields, toDeal, type DealRow } from "./deals";

const ids = STATUSES.map((s) => s.id);

test("the standard statuses: open in order, then won and drop", () => {
  assert.deepEqual(ids, ["prospect", "contacted", "meeting", "proposal", "won", "lose", "drop", "nurture"]);
  assert.deepEqual(STATUSES.filter((s) => s.outcome !== "open").map((s) => [s.id, s.outcome]), [["won", "won"], ["lose", "dropped"], ["drop", "dropped"]]);
  // the labels are the Global Sales Dashboard's own statuses
  assert.deepEqual(STATUSES.map((s) => s.label), ["Prospect", "00_MQL (contact)", "01_SQL (meeting)", "02_Opportunity (Proposal)", "03_Win (Contract)", "04_Lose", "05_Drop", "06_Long-term Nurture"]);
});

test("each status of the old sheet gets a suggestion", () => {
  const s = (t: string) => suggestStatus(parseStatus(t));
  assert.equal(s("00_Prospect"), "prospect");
  assert.equal(s("01_MQL (contact)"), "contacted");
  assert.equal(s("02_SQL (meeting)"), "meeting");
  assert.equal(s("02_opportunity (Proposal)"), "proposal");
  assert.equal(s("03_Drop"), "drop");
  assert.equal(s("05_Drop"), "drop");
  assert.equal(s("Won"), "won");
  // the Global Sales Dashboard's statuses
  assert.equal(s("00_MQL (contact)"), "contacted");
  assert.equal(s("01_SQL (meeting)"), "meeting");
  assert.equal(s("02_opportunity (Proposal)"), "proposal");
  assert.equal(s("03_Win (Contract)"), "won");
  assert.equal(s("04_Lose"), "lose");
  assert.equal(s("05_Drop"), "drop");
  assert.equal(s("06_Long-term Nurture"), "nurture");
  assert.equal(s(""), "prospect");
  assert.equal(s("Waiting for budget"), null);           // no guess: the admin picks
});

// Same shape as the real workbook: title rows, header on row 3.
const c = (text: string, link?: string) => ({ text, link });
const row = (...v: (string | { text: string; link?: string })[]) => v.map((x) => (typeof x === "string" ? c(x) : x));
const sheets: Sheet[] = [
  { name: "Paid & Strategic Client", rows: [row("Sales Tracker"), row(""),
    row("Organization Name", "Contact", "Role", "Segment", "PIC", "Email", "Whatsapp", "Status ▼", "Product Offered", "Leads on", "Next Steps & Requirements", "Proposal Link"),
    row("Acme", "Budi", "HR", "Corporate Training", c("Dinda", "mailto:dinda@udimpact.ai"), "budi@acme.test", "0812", "02_SQL (meeting)", "Workshop", "Sep Week 2", "Send deck", c("Deck", "https://x.test/d")),
    row("Beta", "", "", "", "", "", "", "Waiting for budget"),
    row("Gamma", "", "", "", "", "", "", "Won")] },
  { name: "RFPs", rows: [row(""), row(""),
    row("Organization Name", "Client Type ▼", "Status ▼", "Total Grant Value"),
    row("Donor", "Government", "03_Drop", "$75,000")] },
];
const data = parseWorkbook(sheets);

test("the mapping lists every old status once, with its count and suggestion", () => {
  assert.deepEqual(statusMappings(data), [
    { key: "02_sql (meeting)", label: "02_SQL (meeting)", count: 1, suggested: "meeting" },
    { key: "waiting for budget", label: "Waiting for budget", count: 1, suggested: null },
    { key: "won", label: "Won", count: 1, suggested: "won" },
    { key: "03_drop", label: "03_Drop", count: 1, suggested: "drop" },
  ]);
});

test("the import plan: every deal of every tab, statuses mapped, details and links kept", () => {
  const plan = planImport(data, { "02_sql (meeting)": "meeting", "waiting for budget": "proposal", won: "won", "03_drop": "drop" });
  assert.equal(plan.missing.length, 0);
  assert.deepEqual(plan.rows.map((r) => [r.pipeline, r.org, r.statusId, r.sourceRow]), [
    ["clients", "Acme", "meeting", 4], ["clients", "Beta", "proposal", 5], ["clients", "Gamma", "won", 6], ["rfps", "Donor", "drop", 4],
  ]);
  const acme = plan.rows[0];
  assert.deepEqual([acme.picName, acme.picEmail, acme.contactName, acme.contactEmail, acme.contactWa], ["Dinda", "dinda@udimpact.ai", "Budi", "budi@acme.test", "0812"]);
  assert.deepEqual(acme.details, { product: "Workshop", leadsOn: "Sep Week 2", nextSteps: "Send deck" });
  assert.deepEqual(acme.links, [{ text: "Deck", url: "https://x.test/d" }]);
  assert.deepEqual([plan.rows[3].grantAmount, plan.rows[3].grantCurrency], [75000, "USD"]);
});

test("an import with an unmapped status is not ready", () => {
  const plan = planImport(data, { "02_sql (meeting)": "meeting", won: "won", "03_drop": "drop" });
  assert.deepEqual(plan.missing, ["Waiting for budget"]);
  assert.equal(planImport(data, { "02_sql (meeting)": "nope" }).missing.includes("02_SQL (meeting)"), true);
});

test("links: one per line, “text | url” or a bare url; other lines are refused", () => {
  assert.deepEqual(parseLinks("Deck | https://x.test/d\n\nhttps://y.test\n"), { links: [{ text: "Deck", url: "https://x.test/d" }, { text: "https://y.test", url: "https://y.test" }], bad: [] });
  assert.deepEqual(parseLinks("see drive").bad, ["see drive"]);
  assert.equal(formatLinks([{ text: "Deck", url: "https://x.test/d" }, { text: "https://y.test", url: "https://y.test" }]), "Deck | https://x.test/d\nhttps://y.test");
});

test("the deal form: name, pipeline and status are required; money and links are read", () => {
  const ok = parseDealForm({ pipeline: "rfps", org: "  Donor  ", statusId: "proposal", grant: "Rp 1.500.000", links: "https://g.test", contactEmail: "a@b.test", nextSteps: "Submit\nby Friday" }, ids);
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.deal.org, "Donor");
  assert.deepEqual([ok.deal.grantAmount, ok.deal.grantCurrency], [1500000, "IDR"]);
  assert.deepEqual(ok.deal.details, { grant: "Rp 1.500.000", nextSteps: "Submit\nby Friday" });
  assert.deepEqual(ok.deal.links, [{ text: "https://g.test", url: "https://g.test" }]);

  const bad = parseDealForm({ pipeline: "x", org: " ", statusId: "nope", contactEmail: "budi", links: "drive folder" }, ids);
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.deepEqual(bad.errors.sort(), ["contactEmail", "links", "org", "pipeline", "statusId"]);
});

test("changed fields: what an edit touched, for the history", () => {
  const before = { org: "Acme", statusId: "meeting", details: { nextSteps: "Send deck" }, links: [], picName: "Dinda" } as unknown as DealRow;
  const after = { ...before, statusId: "proposal", details: { nextSteps: "Send deck", product: "Workshop" }, picName: "Dinda" } as DealRow;
  assert.deepEqual(changedFields(before, after), ["statusId", "product"]);
  assert.deepEqual(changedFields(before, before), []);
});

test("a stored deal reads like a parsed one, so the summary and the page share one shape", () => {
  const d = toDeal({ id: "d1", pipeline: "clients", org: "Acme", segment: "", statusId: "won", picName: "Dinda", picEmail: "", contactName: "", contactRole: "", contactEmail: "", contactWa: "",
    details: { leadsOn: "Sep Week 2" }, links: [], grantAmount: null, grantCurrency: "", sourceRow: 4, updatedAt: new Date(0) });
  assert.deepEqual([d.id, d.row, d.status.label, d.status.outcome, d.status.order, d.pic?.name, d.fields.leadsOn], ["d1", 4, "03_Win (Contract)", "won", 4, "Dinda", "Sep Week 2"]);
});

test("completeness: the fields of the deal's pipeline that are filled in (status not counted)", async () => {
  const { completeness, completenessTotal } = await import("./deals");
  const empty = { pipeline: "clients" as const, segment: "", picName: "", contactName: "", contactRole: "", contactEmail: "", contactWa: "", details: {}, links: [] };
  assert.equal(completenessTotal("clients"), 13);    // 6 common + 7 of its form
  assert.equal(completenessTotal("partners"), 10);
  assert.equal(completenessTotal("rfps"), 12);
  assert.equal(completeness(empty), 0);
  const some = { ...empty, segment: "CSR", picName: "Dinda", contactWa: "0812", details: { nextSteps: "call", mou: "Signed" }, links: [{ text: "x", url: "https://x" }] };
  assert.equal(completeness(some), 5);                                 // mou is not a clients field
  assert.equal(completeness({ ...some, contactEmail: "a@b.c" }), 5);    // e-mail or WhatsApp: one way to reach them
  assert.equal(completeness({ ...some, pipeline: "partners" }), 6);     // the same deal moved to partners: mou counts
  const full = { ...empty, segment: "a", picName: "b", contactName: "c", contactRole: "d", contactEmail: "e@f.g", links: [{ text: "x", url: "https://x" }],
    details: { product: "1", description: "2", leadsOn: "3", potential: "4", participants: "5", outcomes: "6", nextSteps: "7" } };
  assert.equal(completeness(full), completenessTotal("clients"));
});

test("fill tier: every field filled first, then deals with a proposal link, then the rest", async () => {
  const { fillTier } = await import("./deals");
  const base = { pipeline: "partners" as const, segment: "", picName: "", contactName: "", contactRole: "", contactEmail: "", contactWa: "", details: {}, links: [] as { text: string; url: string }[] };
  assert.equal(fillTier(base), 0);
  assert.equal(fillTier({ ...base, links: [{ text: "Deck", url: "https://x" }] }), 1);
  const full = { ...base, segment: "a", picName: "b", contactName: "c", contactRole: "d", contactWa: "1", links: [{ text: "Deck", url: "https://x" }],
    details: { description: "1", potential: "2", mou: "3", nextSteps: "4" } };
  assert.equal(fillTier(full), 2);
  assert.equal(fillTier({ ...full, links: [] }), 0);                 // without a proposal it is not complete either
});

test("stage rank: how far a deal got on the way to a win; lose, drop and nurture are not progress", async () => {
  const { stageRank, nextPeak } = await import("./deals");
  assert.deepEqual(["prospect", "contacted", "meeting", "proposal", "won", "lose", "drop", "nurture"].map(stageRank), [0, 1, 2, 3, 4, 0, 0, 0]);
  assert.equal(nextPeak(2, "drop"), 2);          // dropped after a meeting: it was a Lead
  assert.equal(nextPeak(1, "proposal"), 3);
  assert.equal(nextPeak(4, "contacted"), 4);     // the peak never goes down
});

test("the form's Global part: budget in rupiah, KRW by hand, win rate, dates and the Slack link", () => {
  const base = { pipeline: "clients", org: "Acme", statusId: "proposal" };
  const ok = parseDealForm({ ...base, projectName: " AI Clinic ", budgetLocal: "Rp 24.500.000", budgetKrw: "", winRate: "70%",
    followUpOn: "2026-12-01", endOn: "", leadCreatedOn: "2026-06-18", clientType: "Enterprise", country: "Indonesia",
    contactDept: "HR", referralSource: "Other", leadChannel: "Connection", creatorName: "Kusuma", creatorCell: "Glocal",
    slackLink: "https://x.slack.com/archives/A" }, ids);
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.deepEqual(ok.deal.global, { ...EMPTY_GLOBAL, projectName: "AI Clinic", budgetLocal: 24500000, budgetKrw: null, winRate: 70,
    followUpOn: "2026-12-01", endOn: null, leadCreatedOn: "2026-06-18", clientType: "Enterprise", country: "Indonesia",
    contactDept: "HR", referralSource: "Other", leadChannel: "Connection", creatorName: "Kusuma", creatorCell: "Glocal",
    slackLink: "https://x.slack.com/archives/A" });

  const bad = parseDealForm({ ...base, budgetLocal: "sekitar 20 jt", budgetKrw: "abc", winRate: "150", followUpOn: "besok", slackLink: "slack" }, ids);
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.deepEqual(bad.errors.sort(), ["budgetKrw", "budgetLocal", "followUpOn", "slackLink", "winRate"]);
});

test("changed fields include the Global part", () => {
  const g = { projectName: "", budgetLocal: null, budgetKrw: null, winRate: null, followUpOn: null, endOn: null, leadCreatedOn: null,
    clientType: "", country: "", contactDept: "", referralSource: "", leadChannel: "", creatorName: "", creatorCell: "", slackLink: "" };
  const before = { org: "Acme", statusId: "meeting", details: {}, links: [], global: g } as unknown as DealRow;
  const after = { ...before, global: { ...g, winRate: 50, budgetLocal: 1000 } } as unknown as DealRow;
  assert.deepEqual(changedFields(before, after), ["budgetLocal", "winRate"]);
});

test("the PIC is a member (by e-mail) or, for an old PIC that is not one, its text", () => {
  const base = { pipeline: "clients", org: "Acme", statusId: "prospect" };
  const members = ["dinda@udimpact.ai", "kusuma@udimpact.ai"];
  const m = parseDealForm({ ...base, pic: "dinda@udimpact.ai" }, ids, members);
  assert.equal(m.ok && [m.deal.picEmail, m.deal.picName].join("|"), "dinda@udimpact.ai|Dinda");
  const tx = parseDealForm({ ...base, pic: "text:Rani" }, ids, members);
  assert.equal(tx.ok && [tx.deal.picEmail, tx.deal.picName].join("|"), "|Rani");
  const none = parseDealForm({ ...base, pic: "" }, ids, members);
  assert.equal(none.ok && [none.deal.picEmail, none.deal.picName].join("|"), "|");
  const bad = parseDealForm({ ...base, pic: "someone@else.com" }, ids, members);
  assert.equal(bad.ok, false);
  assert.deepEqual(!bad.ok && bad.errors, ["pic"]);
});

test("the import matches sheet PICs to members when it has the list", () => {
  const members = ["dinda@udimpact.ai", "kusuma@udimpact.ai"];
  const plan = planImport(data, { "02_sql (meeting)": "meeting", "waiting for budget": "proposal", won: "won", "03_drop": "drop" }, members);
  assert.equal(plan.rows[0].picEmail, "dinda@udimpact.ai");      // mailto chip, a member
});

test("the brief's fields: a value outside its list is refused, a close date is read", () => {
  const f = { pipeline: "clients", org: "Acme", statusId: "meeting", pillar: "learn", industry: "finance", closeOn: "2027-01-29", purpose: "AI skills" };
  const ok = parseDealForm(f, STATUSES.map((s) => s.id));
  assert.ok(ok.ok && ok.deal.global.pillar === "learn" && ok.deal.global.closeOn === "2027-01-29" && ok.deal.global.purpose === "AI skills");
  const bad = parseDealForm({ ...f, pillar: "teach", closeOn: "soon" }, STATUSES.map((s) => s.id));
  assert.deepEqual(!bad.ok && bad.errors, ["closeOn", "pillar"]);
});

test("a second upload changes only what the sheet changed; leads missing from it stay", async () => {
  const { planPoolUpdate } = await import("./deals");
  const row = { pipeline: "clients", org: "Acme", segment: "NGO", statusId: "meeting", picName: "Dinda", picEmail: "", contactName: "", contactRole: "", contactEmail: "", contactWa: "",
    details: { nextSteps: "Call" }, links: [], grantAmount: null, grantCurrency: "", sourceRow: 2 } as DealRow;
  const first = planPoolUpdate([row], []);
  assert.equal(first.added.length, 1);
  const here = { ...row, id: "a", statusId: "proposal" as const, details: { nextSteps: "Send price" }, base: first.added[0].base, edited: [] };
  const other = { ...here, id: "b", org: "Only here" };
  const again = planPoolUpdate([row], [here, other]);
  assert.deepEqual([again.updates[0].fields, again.added.length, again.absent], [[], 0, ["b"]]);
  const next = planPoolUpdate([{ ...row, statusId: "won", picName: "Sandy", picEmail: "sandy@udimpact.ai" }], [here]).updates[0];
  assert.deepEqual(next.fields.sort(), ["picName", "statusId"]);
  assert.deepEqual([next.deal.picEmail, next.deal.details.nextSteps], ["sandy@udimpact.ai", "Send price"]);
});
