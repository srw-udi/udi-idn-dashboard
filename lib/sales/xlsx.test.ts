import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readXlsx } from "./xlsx";
import { parseWorkbook } from "./parse";

// A small workbook written here, shaped like a Google Sheets export: title rows,
// header on row 3, a people chip (mailto link), a link with display text, a
// formula, rich text and a date. No real client data.
async function fixture(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Dashboard").getCell("B4").value = { formula: "COUNTA('Paid & Strategic Client'!A4:A999)", result: 1 };
  const ws = wb.addWorksheet("Paid & Strategic Client");
  ws.getCell("A1").value = "Sales Tracker";
  ws.getRow(3).values = ["Organization Name", "Contact", "Role", "Segment", "PIC", "Email", "Whatsapp", "Status ▼", "Product Offered", "Descriptions", "Leads on", "", "", "", "Next Steps & Requirements", "Proposal Link"];
  ws.getCell("A4").value = { richText: [{ text: "Acme " }, { font: { bold: true }, text: "Corp" }] };
  ws.getCell("D4").value = "Corporate Training";
  ws.getCell("E4").value = { text: "Dinda Hervi", hyperlink: "mailto:dinda@udimpact.ai" };
  ws.getCell("H4").value = "02_SQL (meeting)";
  ws.getCell("K4").value = new Date(Date.UTC(2026, 8, 8));
  ws.getCell("O4").value = { formula: 'CONCAT("Send ","deck")', result: "Send deck" };
  ws.getCell("P4").value = { text: "Acme - Proposal", hyperlink: "https://docs.google.com/presentation/d/x" };
  ws.getCell("A900").value = "";                          // formatted but empty rows far below
  const lists = wb.addWorksheet("Lists");
  lists.getColumn(2).values = ["Status", "00_Prospect", "02_SQL (meeting)"];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("an .xlsx becomes sheets of {text, link}: links, formulas' results, rich text and dates", async () => {
  const sheets = await readXlsx(await fixture());
  assert.deepEqual(sheets.map((s) => s.name), ["Dashboard", "Paid & Strategic Client", "Lists"]);
  const r4 = sheets[1].rows[3];
  assert.equal(r4[0].text, "Acme Corp");
  assert.deepEqual(r4[4], { text: "Dinda Hervi", link: "mailto:dinda@udimpact.ai" });
  assert.equal(r4[10].text, "2026-09-08");
  assert.equal(r4[14].text, "Send deck");
  assert.deepEqual(r4[15], { text: "Acme - Proposal", link: "https://docs.google.com/presentation/d/x" });
  assert.equal(sheets[0].rows[3][1].text, "1");
  assert.ok(sheets[1].rows.length < 10, "trailing empty rows are dropped");
});

test("parsed end to end, the deal and its PIC e-mail come through", async () => {
  const data = parseWorkbook(await readXlsx(await fixture()));
  const d = data.pipelines[0].deals[0];
  assert.equal(d.org, "Acme Corp");
  assert.deepEqual(d.pic, { name: "Dinda Hervi", email: "dinda@udimpact.ai" });
  assert.equal(d.fields.leadsOn, "2026-09-08");
  assert.deepEqual(d.links, [{ text: "Acme - Proposal", url: "https://docs.google.com/presentation/d/x" }]);
  assert.equal(data.issues.some((i) => i.kind === "status_not_in_list"), false);
});

test("a file that is not an .xlsx is an error, not an empty page", async () => {
  await assert.rejects(readXlsx(Buffer.from("not a workbook")));
});
