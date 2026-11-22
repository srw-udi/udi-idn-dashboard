import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorkbook, normalizeHeader, parseStatus, parseMoney, waLink, type Sheet } from "./parse";

// Synthetic sheets shaped like "IDN-Sales Status 2026": two title rows, the
// header on row 3, dropdown values from "Lists". No real client data.
const c = (text: string, link?: string) => ({ text, link });
const row = (...cells: (string | { text: string; link?: string })[]) => cells.map((x) => (typeof x === "string" ? c(x) : x));
const blank = () => row("");

const CLIENT_HEADER = row("Organization Name", "Contact", "Role", "Segment", "PIC", "Email", "Whatsapp", "Status ▼", "Product Offered",
  "Descriptions", "Leads on", "Potential products/services to offer", "Target Participants", "Target Outcomes",
  "Next Steps & Requirements", "Proposal Link", "Proposal Link", " ", " ");

const clients: Sheet = {
  name: "Paid & Strategic Client",
  rows: [
    row("Sales Tracker"),
    row("Blue text = manual input."),
    CLIENT_HEADER,
    row("Acme Corp", "Budi", "HR Lead", "Corporate Training", c("Dinda Hervi", "mailto:dinda@udimpact.ai"), "budi@acme.test", "0812-3456-7890",
      "02_SQL (meeting)", "", "Workshop", "Sep Week 2", "AI for Working Professionals", "200", "Upskilling", "Send deck",
      c("Acme - Proposal", "https://docs.google.com/presentation/d/x"), ""),
    row("Beta School", "Nama", "", "Educational Institution", "Kusuma", "email", "", "Won", "", "", "Oct Week 1"),
    row("Gamma NGO", "", "", "NGO", "", "", "", "03_Drop"),
    blank(),
    row("", "", "", "", "", "", "", "", "", "orphan note"),
    row("acme corp ", "", "", "Corporate Training", "Dinda Hervi", "", "", "00_Prospect"),
    row("Delta", "", "", "Company CSR", "Dinda Hervi", "", "", ""),
  ],
};

const partners: Sheet = {
  name: "Partners",
  rows: [
    row("Sales Tracker"), row(""),
    row("Company Name", "Contact", "Role", "Client Type ▼", "PIC", "Email", "WA", "Status ▼", "Requirement/Description",
      "Potential products/services to offer", "Partnership Binding (MOU)", "Next Steps", "Proposal Link"),
    row("UMN Ventures", "", "", "Educational Institution", "", "", "", "05_Drop", "", "", "Signed"),
  ],
};

const rfps: Sheet = {
  name: "RFPs",
  rows: [
    row("Sales Tracker"), row(""),
    row("Organization Name", "Client Type ▼", "Contact", "Email", "Status ▼", "Descriptions", "Potential products/services to offer",
      "Total Grant Value", "Target Outcomes", "Next Steps & Requirements", "Target Implementation Timeline", "Call for Proposal Link"),
    row("US Mission", "Government / Local Authority", "", "", "02_opportunity (Proposal)", "AI Pathways", "", "$75,000", "", "Deadline Aug 09",
      "", c("grants.gov", "https://grants.gov/x")),
    row("Ministry", "Government", "", "", "00_Prospect", "", "", "Rp 1.500.000.000"),
    row("Foundation", "NGO/NPO", "", "", "Won", "", "", "about 20k"),
  ],
};

const lists: Sheet = {
  name: "Lists",
  rows: [
    row("Client Type", "Status", "Partnership Binding (MOU)", "", "Source lists for dropdowns."),
    row("Company CSR", "00_Prospect", "Not yet signed"),
    row("Corporate Training", "01_MQL (contact)", "Draft in review"),
    row("Educational Institution", "02_SQL (meeting)", "Signed"),
    row("Government", "03_Drop", "N/A"),
    row("NGO/NPO"),
    row("Other"),
  ],
};

const ignored: Sheet[] = [
  { name: "Dashboard", rows: [row("IDN Sales Status"), row("Total Clients", "Meeting")] },
  { name: "Detail5-Oct Week 1-00_Prospect", rows: [CLIENT_HEADER, row("Copy", "", "", "", "", "", "", "00_Prospect")] },
  { name: "Project TemplateExample-Sinarma", rows: [row("Project Detail Template")] },
];

const data = parseWorkbook([...ignored, clients, partners, rfps, lists]);

test("headers match by name: case, ▼ and spacing do not matter", () => {
  assert.equal(normalizeHeader("  Status ▼ "), "status");
  assert.equal(normalizeHeader("Next Steps &  Requirements"), "next steps & requirements");
});

test("the three pipelines are found by tab name; pivot copies, the dashboard and templates are ignored", () => {
  assert.deepEqual(data.pipelines.map((p) => [p.kind, p.sheet]), [["clients", "Paid & Strategic Client"], ["partners", "Partners"], ["rfps", "RFPs"]]);
});

test("a renamed tab is still found by its columns", () => {
  const d = parseWorkbook([{ ...rfps, name: "Hibah 2027" }, { ...partners, name: "Mitra" }]);
  assert.deepEqual(d.pipelines.map((p) => [p.kind, p.sheet]), [["clients", null], ["partners", "Mitra"], ["rfps", "Hibah 2027"]]);
});

test("rows keep their sheet row number; blank rows and rows without a name are not deals", () => {
  const p = data.pipelines[0];
  assert.deepEqual(p.deals.map((d) => [d.row, d.org]), [[4, "Acme Corp"], [5, "Beta School"], [6, "Gamma NGO"], [9, "acme corp"], [10, "Delta"]]);
});

test("a deal reads every known column, links included", () => {
  const d = data.pipelines[0].deals[0];
  assert.equal(d.segment, "Corporate Training");
  assert.deepEqual(d.pic, { name: "Dinda Hervi", email: "dinda@udimpact.ai" });
  assert.equal(d.status.label, "02_SQL (meeting)");
  assert.equal(d.fields.leadsOn, "Sep Week 2");
  assert.equal(d.fields.nextSteps, "Send deck");
  assert.deepEqual(d.links, [{ text: "Acme - Proposal", url: "https://docs.google.com/presentation/d/x" }]);
});

test("contacts are kept apart, and template placeholders (Nama, email) count as empty", () => {
  assert.deepEqual(data.pipelines[0].deals[0].contact, { name: "Budi", role: "HR Lead", email: "budi@acme.test", wa: "0812-3456-7890" });
  assert.deepEqual(data.pipelines[0].deals[1].contact, { name: "", role: "", email: "", wa: "" });
});

test("a status is open, won or dropped; the NN_ prefix gives the order", () => {
  assert.deepEqual(parseStatus("02_SQL (meeting)"), { label: "02_SQL (meeting)", key: "02_sql (meeting)", order: 2, outcome: "open" });
  assert.equal(parseStatus("03_Drop").outcome, "dropped");
  assert.equal(parseStatus("05_Drop").outcome, "dropped");
  assert.equal(parseStatus("Won").outcome, "won");
  assert.equal(parseStatus("02_opportunity (Proposal)").outcome, "open");
  assert.equal(parseStatus("  ").outcome, "none");
  assert.equal(parseStatus("02_SQL  (Meeting) ").key, parseStatus("02_sql (meeting)").key);
});

test("money: $ and Rp with either thousands separator; text that is not money stays text", () => {
  assert.deepEqual(parseMoney("$75,000"), { currency: "USD", amount: 75000 });
  assert.deepEqual(parseMoney("Rp 1.500.000.000"), { currency: "IDR", amount: 1500000000 });
  assert.deepEqual(parseMoney("IDR 250,000,000"), { currency: "IDR", amount: 250000000 });
  assert.deepEqual(parseMoney("USD 12,500.50"), { currency: "USD", amount: 12500.5 });
  assert.equal(parseMoney("about 20k"), null);
  assert.equal(parseMoney(""), null);
});

test("WhatsApp numbers become wa.me links (08… → 628…)", () => {
  assert.equal(waLink("0812-3456-7890"), "https://wa.me/6281234567890");
  assert.equal(waLink("+62 812 3456 7890"), "https://wa.me/6281234567890");
  assert.equal(waLink("ask Dinda"), null);
});

test("dropdown values come from the Lists tab", () => {
  assert.deepEqual(data.lists.status, ["00_Prospect", "01_MQL (contact)", "02_SQL (meeting)", "03_Drop"]);
  assert.deepEqual(data.lists.segment, ["Company CSR", "Corporate Training", "Educational Institution", "Government", "NGO/NPO", "Other"]);
});

test("data checks point at the sheet rows to fix", () => {
  const find = (kind: string, sheet: string, value?: string) =>
    data.issues.find((i) => i.kind === kind && i.sheet === sheet && (value === undefined || i.value === value));
  assert.deepEqual(find("no_org", "Paid & Strategic Client")?.rows, [8]);
  assert.deepEqual(find("no_status", "Paid & Strategic Client")?.rows, [10]);
  assert.deepEqual(find("no_pic", "Paid & Strategic Client")?.rows, [6]);
  assert.deepEqual(find("duplicate_org", "Paid & Strategic Client", "Acme Corp")?.rows, [4, 9]);
  assert.deepEqual(find("status_not_in_list", "Paid & Strategic Client", "Won")?.rows, [5]);
  assert.deepEqual(find("status_not_in_list", "Partners", "05_Drop")?.rows, [4]);
  assert.deepEqual(find("segment_not_in_list", "Paid & Strategic Client", "NGO")?.rows, [6]);
  assert.deepEqual(find("money_unreadable", "RFPs", "about 20k")?.rows, [6]);
  assert.equal(find("no_pic", "RFPs"), undefined);                // RFPs has no PIC column
  assert.equal(find("unknown_column", "Paid & Strategic Client"), undefined);   // blank " " headers are not columns
});

test("a missing tab or a missing name/status column is reported, not a crash", () => {
  const d = parseWorkbook([{ name: "Partners", rows: [row("Company Name", "Owner", "Stage", "Budget")] }]);
  assert.deepEqual(d.issues.filter((i) => i.kind === "missing_sheet").map((i) => i.value), ["clients", "rfps"]);
  assert.deepEqual(d.issues.find((i) => i.kind === "missing_column")?.value, "status");
  assert.deepEqual(d.issues.find((i) => i.kind === "unknown_column")?.value, "Owner, Stage, Budget");
  assert.equal(parseWorkbook([]).pipelines.every((p) => p.deals.length === 0), true);
});
