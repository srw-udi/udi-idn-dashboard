// lib/sales/standard.ts — UD IMPACT Global Sales & Project Standard v0.4 applied
// to the rows of HQ's Global Sales Dashboard (country tab). Pure.
//
//   Checks:  the nine of Section 7 in its order, plus phones showing #ERROR!
//            (Section 6), grouped by owner (Creator Name).
//   Metrics: Contacted from the outreach list; Leads = rows at 00+ by Lead
//            Created Date; Converted = 03 Win by End Date; Pipeline = Σ Lead
//            sales of rows at 00–02. Amounts in local currency first, ≈ ₩ beside.
import type { GlobalRow } from "./global";
import { krwOf } from "./global";
import { weekOf } from "./week";

/** The seven Status values of HQ's dropdown (Section 2). */
export const HQ_STATUSES = ["00_MQL (contact)", "01_SQL (meeting)", "02_opportunity (Proposal)", "03_Win (Contract)", "04_Lose", "05_Drop", "06_Long-Term Nurture"] as const;

/** Client Type: the eight values of Section 3. */
export const CLIENT_TYPES = ["Enterprise", "SME", "Educational Institution", "NGO/NPO", "Foundation", "Government / Local Authority", "Institution / Public Agency", "Other"] as const;

export const CHECKS = ["status", "budget", "winRate", "followUp", "slack", "dates", "clientType", "company", "leadSales", "phone"] as const;
export type CheckId = (typeof CHECKS)[number];
export type Issue = { check: CheckId; org: string; row: number; detail: string };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const STATUS_KEYS = new Set(HQ_STATUSES.map(norm));          // "Long-term" and "Long-Term" both match
const TYPE_KEYS = new Set(CLIENT_TYPES.map(norm));
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const OPEN = new Set(["contacted", "meeting", "proposal"]);     // 00–02
const NEEDS_AMOUNT = new Set(["meeting", "proposal"]);          // 01–02
const num = (s: string) => { const n = Number(s.replace(/[₩,\s]|krw/gi, "")); return s.trim() && Number.isFinite(n) ? n : null; };

/** Section 7's checks over a country tab; today = YYYY-MM-DD (Jakarta). */
export function hqChecks(rows: GlobalRow[], today: string) {
  const issues: (Issue & { owner: string })[] = [];
  const add = (r: GlobalRow, check: CheckId, detail = "") => issues.push({ owner: r.creatorName || "", check, org: r.org, row: r.row, detail });
  const seen = new Map<string, GlobalRow>();

  for (const r of rows) {
    const nurture = r.statusId === "nurture";
    // 1 Status from the dropdown only
    if (!STATUS_KEYS.has(norm(r.raw.status))) add(r, "status", r.raw.status);
    // 2–3 amount and win rate from 01
    if (NEEDS_AMOUNT.has(r.statusId) && r.budgetKrw === null && r.budgetLocal === null) add(r, "budget");
    if (NEEDS_AMOUNT.has(r.statusId) && r.winRate === null) add(r, "winRate");
    // 4 a follow-up date at 00–02, not in the past
    if (OPEN.has(r.statusId) && (!r.followUpOn || r.followUpOn < today)) add(r, "followUp", r.followUpOn ?? "");
    // 5 the lead's Slack thread
    if (!r.slackLink) add(r, "slack");
    // 6 dates as YYYY-MM-DD, no future Lead Created Date
    const badDates = (["followUpOn", "endOn", "leadCreatedOn"] as const)
      .filter((k) => { const v = r.raw[k]; return v && v !== "-" && !(nurture && k === "followUpOn") && !ISO.test(v); });
    if (badDates.length) add(r, "dates", badDates.map((k) => r.raw[k]).join(", "));
    else if (r.leadCreatedOn && r.leadCreatedOn > today) add(r, "dates", r.leadCreatedOn);
    // 7 Client Type from the eight values
    if (!TYPE_KEYS.has(norm(r.clientType))) add(r, "clientType", r.clientType);
    // 8 a company name; one row per company and project
    const key = `${norm(r.org)}|${norm(r.projectName)}`;
    if (!r.org) add(r, "company");
    else if (seen.has(key)) { const first = seen.get(key)!; if (!issues.some((i) => i.check === "company" && i.row === first.row)) add(first, "company", r.org); add(r, "company", r.org); }
    else seen.set(key, r);
    // 9 Lead sales = KRW × win rate (1 % or ₩1 slack)
    if (!nurture && r.budgetKrw !== null && r.winRate !== null) {
      const want = (r.budgetKrw * r.winRate) / 100, got = num(r.raw.leadSales);
      if (got === null || Math.abs(got - want) > Math.max(1, want * 0.01)) add(r, "leadSales", r.raw.leadSales);
    }
    // 10 phone numbers that broke into #ERROR! (Section 6)
    if (r.raw.phoneError) add(r, "phone");
  }

  const counts = Object.fromEntries(CHECKS.map((c) => [c, issues.filter((i) => i.check === c).length])) as Record<CheckId, number>;
  const owners = new Map<string, Issue[]>();
  for (const { owner, ...i } of issues) owners.set(owner, [...(owners.get(owner) ?? []), i]);
  const byOwner = [...owners].map(([owner, list]) => ({ owner, issues: list.sort((a, b) => CHECKS.indexOf(a.check) - CHECKS.indexOf(b.check) || a.row - b.row) }))
    .sort((a, b) => b.issues.length - a.issues.length || a.owner.localeCompare(b.owner));
  return { counts, byOwner };
}

export type Period = { from: string; to: string };

/** This week (Monday–Sunday), this calendar month, or the targets' year. */
export function periodOf(kind: "week" | "month" | "year", today: string, year: number): Period {
  if (kind === "week") { const w = weekOf(today); return { from: w.start, to: w.end }; }
  if (kind === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-${String(last).padStart(2, "0")}` };
}

const inPeriod = (d: string | null, p: Period) => !!d && d >= p.from && d <= p.to;

/**
 * Section 4's metrics for a period. `contacted` comes from the outreach list.
 * The pipeline is a snapshot (open rows now), not limited to the period.
 */
export function hqMetrics(rows: GlobalRow[], contacted: number, p: Period, rate: number | null) {
  let leads = 0, converted = 0, convertedKrw = 0, convertedLocal = 0, pipelineKrw = 0, pipelineLocal = 0;
  for (const r of rows) {
    if (inPeriod(r.leadCreatedOn, p)) leads++;
    if (r.statusId === "won" && inPeriod(r.endOn, p)) {
      converted++;
      convertedKrw += krwOf(r, rate) ?? 0;
      convertedLocal += r.budgetLocal ?? 0;
    }
    if (OPEN.has(r.statusId) && r.winRate !== null) {
      pipelineKrw += ((krwOf(r, rate) ?? 0) * r.winRate) / 100;
      pipelineLocal += ((r.budgetLocal ?? 0) * r.winRate) / 100;
    }
  }
  return {
    contacted, leads, converted, convertedKrw, convertedLocal, pipelineKrw, pipelineLocal,
    leadRate: contacted ? leads / contacted : null, conversionRate: leads ? converted / leads : null,
  };
}

/** Outreach entries that replied (reached 00 at some point) and have no row in HQ's tab: to register as 00 or 01. */
export function missingFromHq<T extends { org: string; peakRank: number }>(pool: T[], hq: GlobalRow[]): T[] {
  const inHq = new Set(hq.map((r) => norm(r.org)));
  const seen = new Set<string>();
  return pool.filter((p) => {
    const k = norm(p.org);
    if (p.peakRank < 1 || inHq.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
