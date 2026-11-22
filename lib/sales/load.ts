// lib/sales/load.ts — the Sales tab's data: the .xlsx at SALES_XLSX_PATH
// (Google Sheets: File > Download > .xlsx). Read-only. Parsed again only when
// the file changes, so replacing it and reloading the page is the update.
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { parseWorkbook, type SalesData } from "./parse";
import { readXlsx } from "./xlsx";

export type SalesLoad =
  | { state: "unset" }
  | { state: "error"; reason: "missing" | "unreadable"; file: string }
  | { state: "ok"; data: SalesData; file: string; savedAt: Date };

let cached: { key: string; data: SalesData } | null = null;

export async function loadSales(env: Record<string, string | undefined> = process.env): Promise<SalesLoad> {
  const path = env.SALES_XLSX_PATH?.trim();
  if (!path) return { state: "unset" };
  const file = basename(path);
  let st;
  try {
    st = await stat(path);
  } catch {
    return { state: "error", reason: "missing", file };
  }
  const key = `${path}:${st.mtimeMs}:${st.size}`;
  try {
    if (cached?.key !== key) cached = { key, data: parseWorkbook(await readXlsx(await readFile(path))) };
  } catch (e) {
    console.error("sales: could not read", file, e);
    return { state: "error", reason: "unreadable", file };
  }
  return { state: "ok", data: cached.data, file, savedAt: st.mtime };
}
