// lib/sales/xlsx.ts — an .xlsx file (Google Sheets: File > Download > .xlsx)
// as the plain sheets lib/sales/parse.ts reads: rows of {text, link}.
// Formulas give their saved result, rich text its plain text, dates YYYY-MM-DD.
import ExcelJS from "exceljs";
import type { Cell, Sheet } from "./parse";

type Value = ExcelJS.CellValue;

function textOf(v: Value): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v !== "object") return String(v);
  if ("richText" in v) return v.richText.map((r) => r.text).join("");
  if ("hyperlink" in v) return textOf(v.text as Value);
  if ("result" in v) return textOf(v.result as Value);
  if ("error" in v) return "";
  return "";
}

function cellOf(c: ExcelJS.Cell): Cell {
  const v = c.value;
  const link = (v && typeof v === "object" && "hyperlink" in v ? v.hyperlink : undefined) ?? c.hyperlink;
  const text = textOf(v);
  return link ? { text, link } : { text };
}

export async function readXlsx(file: Buffer | ArrayBuffer): Promise<Sheet[]> {
  const wb = new ExcelJS.Workbook();
  // exceljs' own Buffer type predates Node's generic Buffer<ArrayBuffer>.
  await wb.xlsx.load(file as unknown as ExcelJS.Buffer);
  return wb.worksheets.map((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: Cell[] = [];
      row.eachCell({ includeEmpty: true }, (c, col) => { cells[col - 1] = cellOf(c); });
      rows[n - 1] = Array.from(cells, (c) => c ?? { text: "" });
    });
    const filled = Array.from(rows, (r) => r ?? []);
    while (filled.length && filled[filled.length - 1].every((c) => !c.text)) filled.pop();
    return { name: ws.name, rows: filled };
  });
}
