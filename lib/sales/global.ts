// lib/sales/global.ts — the Global Sales Dashboard (HQ's sheet) on top of the
// internal pool. Pure.
//
//   In the report: every deal that reached 00_MQL (contacted) or further, also
//                  when it was lost, dropped or put in nurture later (peakRank ≥ 1).
//   Budget:        typed in rupiah; KRW = rupiah × the rate members set, unless a
//                  KRW amount was typed by hand. Lead sales = KRW × win rate.
//   HQ metrics:    Contacted = reached MQL, Leads = reached SQL (meeting),
//                  Converted = 03_Win; the pipeline weights open deals by win rate.
//   Import/export: the sheet's own columns, matched to the pool by company name.
import { STATUSES, isStatusId, suggestStatus, type StatusId } from "./deals";
import { mergeRow } from "./merge";
import { normalizeHeader, parseStatus, type Cell, type Sheet } from "./parse";

// ---- numbers ---------------------------------------------------------------

/** "24.500.000", "Rp 24,500,000" → 24500000; "" → null; not a number → undefined. */
export function parseIdr(text: string): number | null | undefined {
  const s = text.trim().replace(/^(rp\.?|idr)\s*/i, "").replace(/[,.]-$/, "").replace(/\s/g, "");
  if (!s) return null;
  if (!/^\d[\d.,]*$/.test(s)) return undefined;
  const digits = /[.,]\d{1,2}$/.test(s) && !/[.,]\d{3}[.,]/.test(s) ? s.replace(/[.,](\d{1,2})$/, "") : s;
  const n = Number(digits.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

/** KRW per rupiah: "0.079" or "0,079"; null when not a positive number. */
export function parseRate(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 100 ? n : null;
}

/** Percent 0–100. The sheet writes 0–1 (1 = 100 %); "70%" and "70" read as 70. */
export function parseWinRate(text: string): number | null | undefined {
  const s = text.trim().replace(",", ".");
  if (!s) return null;
  const pct = s.endsWith("%");
  const n = Number(pct ? s.slice(0, -1) : s);
  if (!Number.isFinite(n) || n < 0) return undefined;
  const v = !pct && n <= 1 ? n * 100 : n;
  return v <= 100 ? Math.round(v) : undefined;
}

/** "2026-06-18", "18/06/2026" → "2026-06-18"; anything else → null. */
export function parseDay(text: string): string | null {
  const s = text.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return null;
}

/** KRW typed by hand, else rupiah × the rate of the day it was typed (krwRate); today's rate for older leads. */
export const krwOf = (d: { budgetLocal: number | null; budgetKrw: number | null; krwRate?: number | null }, rate: number | null): number | null => {
  const r = d.krwRate ?? rate;
  return d.budgetKrw ?? (d.budgetLocal !== null && r ? Math.round(d.budgetLocal * r) : null);
};

export const leadSales = (krw: number | null, winRate: number | null): number | null =>
  krw === null || winRate === null ? null : Math.round((krw * winRate) / 100);

// ---- HQ metrics ------------------------------------------------------------

export type GlobalDeal = {
  statusId: string; peakRank: number; budgetLocal: number | null; budgetKrw: number | null; winRate: number | null; followUpOn: string | null; krwRate?: number | null;
};

/** Stage weights when a deal has no win rate yet (the HQ draft's Global Common Metrics). */
const STAGE_WEIGHT: Record<string, number> = { contacted: 0.01, meeting: 0.10, proposal: 0.25 };
const OPEN_FOR_PIPELINE = new Set(["contacted", "meeting", "proposal"]);

export function globalMetrics(deals: GlobalDeal[], rate: number | null, today: string) {
  const counts = { contacted: 0, leads: 0, converted: 0 };
  let convertedKrw = 0, pipelineKrw = 0, overdue = 0, missingBudget = 0;
  for (const d of deals) {
    if (d.peakRank >= 1) counts.contacted++;
    if (d.peakRank >= 2) counts.leads++;
    const krw = krwOf(d, rate);
    if (d.budgetLocal === null && d.budgetKrw === null) missingBudget++;
    if (d.statusId === "won") { counts.converted++; convertedKrw += krw ?? 0; }
    if (OPEN_FOR_PIPELINE.has(d.statusId)) {
      pipelineKrw += (krw ?? 0) * (d.winRate !== null ? d.winRate / 100 : STAGE_WEIGHT[d.statusId] ?? 0);
      if (d.followUpOn && d.followUpOn < today) overdue++;
    }
  }
  return { counts, convertedKrw, pipelineKrw, overdue, missingBudget };
}

/** HQ's 2026 targets for Indonesia (Global Common Metrics v0.2 draft). */
export const GLOBAL_TARGETS = { year: 2026, contacted: 580, leads: 175, converted: 18, convertedKrw: 15_000_000_000 };

// ---- the sheet's columns ---------------------------------------------------

export const GLOBAL_HEADERS = [
  "Creator Name", "Creator's Cell (Department)", "Client Company Name", "Client Type", "Client's Country", "Client Contact Name",
  "Client Contact's Department", "Client Contact's Job Position", "Client Contact's Email", "Client Contact's Phone Number",
  "Referral Source for Underdogs", "how the lead found out", "Project Name", "Budget Size (Excluding VAT, KRW)", "Budget Size (Local Currency)",
  "Status", "Expected Win rate(%)", "Expected Follow-up Date", "End Date", "Lead sales", "Lead Created Date", "slack link",
] as const;

export type GlobalFields = {
  org: string; statusId: string; creatorName: string; creatorCell: string; clientType: string; country: string;
  contactName: string; contactDept: string; contactRole: string; contactEmail: string; contactWa: string;
  referralSource: string; leadChannel: string; projectName: string; budgetLocal: number | null; budgetKrw: number | null;
  winRate: number | null; followUpOn: string | null; endOn: string | null; leadCreatedOn: string | null; slackLink: string;
};

const label = (id: string) => STATUSES.find((s) => s.id === id)?.label ?? id;

/** One deal as a row of HQ's sheet (win rate 0–1, as the sheet writes it). */
export function globalRow(d: GlobalFields & { krwRate?: number | null }, rate: number | null): (string | number)[] {
  const krw = krwOf(d, rate);
  const win = d.statusId === "won" ? 100 : d.winRate;   // a contract is 100%, also when an older win rate is stored
  return [
    d.creatorName, d.creatorCell, d.org, d.clientType, d.country, d.contactName, d.contactDept, d.contactRole, d.contactEmail, d.contactWa,
    d.referralSource, d.leadChannel, d.projectName, krw ?? "", d.budgetLocal ?? "", label(d.statusId),
    win === null ? "" : win / 100, d.followUpOn ?? "", d.endOn ?? "", leadSales(krw, win) ?? "", d.leadCreatedOn ?? "", d.slackLink,
  ];
}

// ---- reading HQ's sheet ----------------------------------------------------

type Key = keyof GlobalFields;
const COLUMN: Record<string, Key> = {
  "creator name": "creatorName", "creator's cell (department)": "creatorCell", "client company name": "org", "client type": "clientType",
  "client's country": "country", "client contact name": "contactName", "client contact's department": "contactDept",
  "client contact's job position": "contactRole", "client contact's email": "contactEmail", "client contact's phone number": "contactWa",
  "referral source for underdogs": "referralSource", "how the lead found out": "leadChannel", "project name": "projectName",
  "budget size (excluding vat, krw)": "budgetKrw", "budget size (local currency)": "budgetLocal", status: "statusId",
  "expected win rate(%)": "winRate", "expected follow-up date": "followUpOn", "end date": "endOn", "lead created date": "leadCreatedOn",
  "slack link": "slackLink",
};
// Template placeholders and "nothing" markers.
const EMPTY = new Set(["nama", "name", "email", "e-mail", "0", "-", "–", "n/a", "na", "tbd", "project name", "link"]);

/** The sheet's own text for the columns the standard checks (format, lead sales), before any reading. */
export type GlobalRaw = {
  status: string; budgetKrw: string; budgetLocal: string; winRate: string; followUpOn: string; endOn: string; leadCreatedOn: string;
  leadSales: string; phoneError: boolean;
};
export type GlobalRow = GlobalFields & { row: number; raw: GlobalRaw };

/** Every row of the sheet that names a company. Status maps to the standard list (unknown → contacted: it is in HQ's sheet). */
export function parseGlobalSheet(sheets: Sheet[]): GlobalRow[] {
  const out: GlobalRow[] = [];
  for (const sheet of sheets) {
    const hi = sheet.rows.findIndex((r) => r.some((c) => normalizeHeader(c.text) === "client company name"));
    if (hi < 0) continue;
    const cols = new Map<Key, number>();
    let leadSalesCol = -1;
    sheet.rows[hi].forEach((c, i) => {
      const h = normalizeHeader(c.text.replace(/\n/g, " "));
      const k = COLUMN[h];
      if (k && !cols.has(k)) cols.set(k, i);
      if (h === "lead sales" && leadSalesCol < 0) leadSalesCol = i;
    });
    sheet.rows.slice(hi + 1).forEach((cells, i) => {
      const cell = (k: Key): Cell | undefined => (cols.has(k) ? cells[cols.get(k)!] : undefined);
      const rawText = (k: Key) => (cell(k)?.text ?? "").replace(/\s+/g, " ").trim();
      const text = (k: Key) => { const v = rawText(k); return EMPTY.has(v.toLowerCase()) ? "" : v; };
      const krw = (v: string) => v.replace(/^(₩|krw)\s*/i, "");
      const org = text("org");
      if (!org) return;
      const st = suggestStatus(parseStatus(text("statusId")));
      const slack = cell("slackLink");
      const slackUrl = [slack?.link, slack?.text].find((v) => v && /^https?:\/\//i.test(v)) ?? "";
      const num = (v: number | null | undefined) => (v === undefined ? null : v);
      out.push({
        row: hi + i + 2, org,
        statusId: st && isStatusId(st) && st !== "prospect" ? st : "contacted",
        creatorName: text("creatorName"), creatorCell: text("creatorCell"), clientType: text("clientType"), country: text("country"),
        contactName: text("contactName"), contactDept: text("contactDept"), contactRole: text("contactRole"),
        contactEmail: text("contactEmail").includes("@") ? text("contactEmail") : "", contactWa: text("contactWa"),
        referralSource: text("referralSource"), leadChannel: text("leadChannel"), projectName: text("projectName"),
        budgetKrw: num(parseIdr(krw(text("budgetKrw")))) || null, budgetLocal: num(parseIdr(text("budgetLocal"))) || null,
        winRate: num(parseWinRate(text("winRate"))),
        followUpOn: parseDay(text("followUpOn")), endOn: parseDay(text("endOn")), leadCreatedOn: parseDay(text("leadCreatedOn")),
        slackLink: slackUrl,
        raw: {
          status: rawText("statusId"), budgetKrw: rawText("budgetKrw"), budgetLocal: rawText("budgetLocal"), winRate: rawText("winRate"),
          followUpOn: rawText("followUpOn"), endOn: rawText("endOn"), leadCreatedOn: rawText("leadCreatedOn"),
          leadSales: leadSalesCol >= 0 ? (cells[leadSalesCol]?.text ?? "").trim() : "",
          phoneError: /#error/i.test(rawText("contactWa")),
        },
      });
    });
  }
  return out;
}

const nameKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Each row takes the first pool deal with the same company name not taken yet.
 * A second row for a company already matched is a second project (sameAs);
 * a company not in the pool at all is unmatched (it should have been there).
 */
export function matchGlobalRows(rows: GlobalRow[], pool: { id: string; org: string }[]) {
  const byName = new Map<string, string[]>();
  for (const p of pool) byName.set(nameKey(p.org), [...(byName.get(nameKey(p.org)) ?? []), p.id]);
  const taken = new Set<string>();
  const matched: { dealId: string; row: GlobalRow }[] = [];
  const repeated: { sameAs: string; row: GlobalRow }[] = [];
  const unmatched: GlobalRow[] = [];
  for (const r of rows) {
    const ids = byName.get(nameKey(r.org)) ?? [];
    const free = ids.find((id) => !taken.has(id));
    if (free) { taken.add(free); matched.push({ dealId: free, row: r }); }
    else if (ids.length) repeated.push({ sameAs: ids[0], row: r });
    else unmatched.push(r);
  }
  return { matched, repeated, unmatched };
}

// ---- the import plan -------------------------------------------------------

export type PoolDeal = { id: string; org: string; statusId: string; peakRank: number; contactName: string; contactRole: string; contactEmail: string; contactWa: string;
  current?: Record<string, unknown>; base?: Record<string, unknown> | null; edited?: string[] };   // what is stored, the row as last uploaded, fields edited here
type GlobalData = Omit<GlobalFields, "org" | "statusId">;
export type GlobalUpdate = { dealId: string; fromStatus: string; toStatus: string; peakRank: number; data: Partial<GlobalData>; base: Record<string, unknown> };
export type GlobalCreate = { org: string; statusId: string; peakRank: number; reason: "second_project" | "not_in_pool"; sheetRow: number; data: GlobalData };

const RANKS: Record<string, number> = { contacted: 1, meeting: 2, proposal: 3, won: 4 };
/** In HQ's sheet means contacted at least, whatever the status says now. */
const peakFor = (peak: number, statusId: string) => Math.max(peak, RANKS[statusId] ?? 0, 1);

const DATA_KEYS = Object.values(COLUMN).filter((k) => k !== "org" && k !== "statusId") as (keyof GlobalData)[];
const dataOf = (r: GlobalRow): GlobalData => Object.fromEntries(DATA_KEYS.map((k) => [k, r[k]])) as GlobalData;

/**
 * What HQ's sheet changed since its last upload wins on matched deals; what was
 * edited here in the meantime stays, and an empty cell erases nothing
 * (lib/sales/merge.ts). The pool's contact stays, the sheet only fills it in.
 */
export function planGlobalImport(rows: GlobalRow[], pool: PoolDeal[]) {
  const byId = new Map(pool.map((p) => [p.id, p]));
  const m = matchGlobalRows(rows, pool);
  const updates: GlobalUpdate[] = m.matched.map(({ dealId, row }) => {
    const p = byId.get(dealId)!;
    const base = { ...dataOf(row), statusId: row.statusId };
    const incoming: Record<string, unknown> = { ...base };
    for (const k of ["contactName", "contactRole", "contactEmail", "contactWa"] as const) if (p[k]) delete incoming[k];
    const { statusId, ...data } = mergeRow({ ...p.current, ...p }, incoming, p.base ?? null, p.edited ?? []);
    const toStatus = (statusId as StatusId | undefined) ?? p.statusId;
    return { dealId, fromStatus: p.statusId, toStatus, peakRank: peakFor(p.peakRank, toStatus), data: data as Partial<GlobalData>, base };
  });
  const creates: GlobalCreate[] = [
    // a second project keeps the pool's spelling of the company
    ...m.repeated.map(({ sameAs, row }) => ({ org: byId.get(sameAs)!.org, statusId: row.statusId, peakRank: peakFor(0, row.statusId), reason: "second_project" as const, sheetRow: row.row, data: dataOf(row) })),
    ...m.unmatched.map((row) => ({ org: row.org, statusId: row.statusId, peakRank: peakFor(0, row.statusId), reason: "not_in_pool" as const, sheetRow: row.row, data: dataOf(row) })),
  ].sort((a, b) => a.sheetRow - b.sheetRow);
  const changes = new Map<string, number>();
  for (const u of updates) if (u.fromStatus !== u.toStatus) changes.set(`${u.fromStatus}>${u.toStatus}`, (changes.get(`${u.fromStatus}>${u.toStatus}`) ?? 0) + 1);
  return {
    updates, creates,
    statusChanges: [...changes].map(([k, n]) => { const [from, to] = k.split(">"); return { from, to, n }; }),
  };
}

export type { StatusId };
