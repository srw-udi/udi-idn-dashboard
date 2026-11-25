// lib/google/sheets.ts — reads one tab of a Google Sheet with a service account
// (read-only scope), for the HQ Global Sales Dashboard (lib/sales/hq.ts). No SDK:
// a signed JWT is exchanged for an access token, then one Sheets API request
// returns the tab's formatted values and hyperlinks.
//
//   GOOGLE_SERVICE_ACCOUNT_JSON: the service account's JSON key, pasted whole.
//   The sheet must be shared with the service account's e-mail (Viewer).
// Server-only: the key never reaches the browser.
import { createSign } from "node:crypto";
import type { Cell, Sheet } from "@/lib/sales/parse";

export type ServiceAccount = { email: string; key: string };

export function parseServiceAccount(json: string | undefined): ServiceAccount | null {
  if (!json?.trim()) return null;
  try {
    const j = JSON.parse(json) as { client_email?: unknown; private_key?: unknown };
    if (typeof j.client_email !== "string" || typeof j.private_key !== "string") return null;
    return { email: j.client_email, key: j.private_key.replace(/\\n/g, "\n") };
  } catch {
    return null;
  }
}

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** A JWT for Google's token endpoint, valid one hour from `now` (seconds). */
export function signJwt(sa: ServiceAccount, scope: string, now: number): string {
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.key).toString("base64url");
  return `${unsigned}.${sig}`;
}

/** "https://docs.google.com/spreadsheets/d/<id>/edit…" or a bare id → the id. */
export function sheetIdOf(v: string): string | null {
  const s = v.trim();
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{8,}$/.test(s) ? s : null;
}

type Grid = { sheets?: { properties?: { title?: string; sheetId?: number }; data?: { rowData?: { values?: { formattedValue?: string; hyperlink?: string }[] }[] }[] }[] };

/** The Sheets API grid of one tab as rows of {text, link}, like lib/sales/xlsx.ts. */
export function gridToSheet(grid: Grid): Sheet | null {
  const s = grid.sheets?.[0];
  if (!s) return null;
  const rows: Cell[][] = (s.data?.[0]?.rowData ?? []).map((r) =>
    (r.values ?? []).map((v) => (v.hyperlink ? { text: v.formattedValue ?? "", link: v.hyperlink } : { text: v.formattedValue ?? "" })));
  return { name: s.properties?.title ?? "", rows };
}

let token: { value: string; until: number; email: string } | null = null;

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (token && token.email === sa.email && token.until > now + 60) return token.value;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signJwt(sa, SCOPE, now) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Google token request answered ${res.status}`);
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) throw new Error("Google token reply had no access_token");
  token = { value: j.access_token, until: now + (j.expires_in ?? 3600), email: sa.email };
  return token.value;
}

export class SheetAccessError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** One tab: formatted values and hyperlinks, plus its gid for links. 403/404 mean the sheet is not shared with the service account (or the id is wrong). */
export async function readTab(sa: ServiceAccount, sheetId: string, tab: string): Promise<{ sheet: Sheet; gid: number | null }> {
  const fields = "sheets(properties(title,sheetId),data(rowData(values(formattedValue,hyperlink))))";
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?includeGridData=true` +
    `&ranges=${encodeURIComponent(`'${tab.replace(/'/g, "''")}'`)}&fields=${encodeURIComponent(fields)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(sa)}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new SheetAccessError(res.status, `Sheets API answered ${res.status}`);
  const grid = (await res.json()) as Grid;
  const sheet = gridToSheet(grid);
  if (!sheet) throw new SheetAccessError(404, `tab "${tab}" not found`);
  return { sheet, gid: grid.sheets?.[0]?.properties?.sheetId ?? null };
}
