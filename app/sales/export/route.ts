// /sales/export — the Global report as an .xlsx in HQ's columns (Global Sales
// Dashboard, tab "indonesia"), to paste or upload instead of typing it again.
// Editors and admins only: it holds client contacts.
import ExcelJS from "exceljs";
import { can } from "@/lib/access";
import { currentUser, hasDashboardDb } from "@/lib/session";
import { krwRate } from "@/lib/settings";
import { GLOBAL_HEADERS } from "@/lib/sales/global";
import { globalExportRows } from "@/lib/sales/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.redirect(new URL("/signin", req.url), 307);
  if (!can(user.role, "edit")) return new Response("Forbidden", { status: 403 });
  if (!hasDashboardDb()) return new Response("No dashboard database", { status: 503 });

  const { rate } = await krwRate();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("indonesia");
  ws.addRow([...GLOBAL_HEADERS]).font = { bold: true };
  for (const r of await globalExportRows(rate)) ws.addRow(r);
  for (const i of [14, 15, 20]) ws.getColumn(i).numFmt = "#,##0";     // KRW, local currency, lead sales
  ws.getColumn(17).numFmt = "0%";                                       // win rate, 0–1 as in the sheet
  ws.columns.forEach((c) => { c.width = 18; });
  ws.views = [{ state: "frozen", ySplit: 1 }];

  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  return new Response(await wb.xlsx.writeBuffer(), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="Global Sales Dashboard - IDN - ${day}.xlsx"`,
      "cache-control": "private, no-store",
    },
  });
}
