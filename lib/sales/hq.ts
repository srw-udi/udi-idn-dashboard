// lib/sales/hq.ts — the HQ Global Sales Dashboard's country tab, the source of
// truth for leads (Standard v0.4, Section 1). Read-only through a service
// account (lib/google/sheets.ts), cached a few minutes; members can reload.
//
//   GOOGLE_SERVICE_ACCOUNT_JSON  the service account's JSON key
//   HQ_SALES_SHEET_ID            the sheet's id, or its link
//   HQ_SALES_SHEET_TAB           the country tab (default "indonesia")
//   HQ_SALES_XLSX                development only: read the tab from a local
//                                .xlsx (a download of HQ's sheet) instead
import { readFile } from "node:fs/promises";
import { unstable_cache } from "next/cache";
import { parseServiceAccount, readTab, sheetIdOf, SheetAccessError } from "@/lib/google/sheets";
import { parseGlobalSheet, type GlobalRow } from "./global";
import { readXlsx } from "./xlsx";

export const HQ_TAG = "hq-sales";
const REFRESH_SECONDS = 300;

type Env = Record<string, string | undefined>;

export function hqConfig(env: Env = process.env) {
  const sa = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const sheetId = sheetIdOf(env.HQ_SALES_SHEET_ID ?? "");
  if (!sa || !sheetId) return null;
  return { sa, sheetId, tab: env.HQ_SALES_SHEET_TAB?.trim() || "indonesia" };
}

export type HqLoad =
  | { state: "unset" }
  | { state: "error"; reason: "no_access" | "not_found" | "failed"; serviceEmail: string }
  | { state: "ok"; rows: GlobalRow[]; fetchedAt: string; sheetUrl: string; rowUrl: (row: number) => string };

const fetchTab = unstable_cache(
  async (sheetId: string, tab: string) => {
    const cfg = hqConfig()!;
    const { sheet, gid } = await readTab(cfg.sa, sheetId, tab);
    return { rows: parseGlobalSheet([sheet]), gid, fetchedAt: new Date().toISOString() };
  },
  ["hq-sales-tab-v1"],
  { revalidate: REFRESH_SECONDS, tags: [HQ_TAG] },
);

/** Development only: the tab from a local .xlsx, never in production. */
export function hqFixture(env: Env = process.env): string | null {
  return env.NODE_ENV !== "production" && env.HQ_SALES_XLSX?.trim() ? env.HQ_SALES_XLSX.trim() : null;
}

export async function loadHq(): Promise<HqLoad> {
  const fixture = hqFixture();
  if (fixture) {
    const tab = process.env.HQ_SALES_SHEET_TAB?.trim() || "indonesia";
    const sheets = await readXlsx(await readFile(fixture));
    const pick = sheets.filter((s) => s.name.toLowerCase() === tab.toLowerCase());
    return { state: "ok", rows: parseGlobalSheet(pick.length ? pick : sheets), fetchedAt: new Date().toISOString(),
      sheetUrl: "#", rowUrl: (row) => `#row-${row}` };
  }
  const cfg = hqConfig();
  if (!cfg) return { state: "unset" };
  try {
    const { rows, gid, fetchedAt } = await fetchTab(cfg.sheetId, cfg.tab);
    const base = `https://docs.google.com/spreadsheets/d/${cfg.sheetId}/edit`;
    return {
      state: "ok", rows, fetchedAt,
      sheetUrl: gid === null ? base : `${base}#gid=${gid}`,
      rowUrl: (row) => (gid === null ? base : `${base}#gid=${gid}&range=A${row}`),
    };
  } catch (e) {
    console.error("hq sales: read failed", e);
    const reason = e instanceof SheetAccessError ? (e.status === 403 ? "no_access" : e.status === 404 ? "not_found" : "failed") : "failed";
    return { state: "error", reason, serviceEmail: cfg.sa.email };
  }
}
