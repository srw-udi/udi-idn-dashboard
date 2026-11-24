// lib/sales/prefs.ts — what members set for everyone on the Sales tab, besides
// the tabs (lib/sales/tabs.ts): which cards are hidden, and HQ's targets.
// Both stored as JSON in app_settings (sales_cards, sales_targets). Pure.
import { GLOBAL_TARGETS, parseIdr } from "./global";

/**
 * Cards a member may hide. The lists of leads and the exchange-rate card stay,
 * since work happens there.
 */
export const SALES_CARDS = [
  "week.kpis",        // Contact this week: late / this week / no date / later
  "pool.kpis",        // a pipeline: leads / in progress / won / dropped
  "pool.status",      // a pipeline: by status
  "pool.segment",     // a pipeline: by segment and PIC
  "pool.weekly",      // a pipeline: new leads per week (Leads on)
  "global.targets",   // Global report: HQ's targets
  "global.pipeline",  // Global report: weighted pipeline, late follow-ups, missing budgets
  "global.status",    // Global report: leads by status
] as const;
export type SalesCard = (typeof SALES_CARDS)[number];

const isCard = (v: unknown): v is SalesCard => (SALES_CARDS as readonly unknown[]).includes(v);

export function parseHiddenCards(raw: string | null): SalesCard[] {
  let j: unknown = [];
  try { j = raw ? JSON.parse(raw) : []; } catch { j = []; }
  return Array.isArray(j) ? [...new Set(j.filter(isCard))] : [];
}

export const toggleCard = (hidden: SalesCard[], card: SalesCard, hide: boolean): SalesCard[] =>
  SALES_CARDS.filter((c) => (c === card ? hide : hidden.includes(c)));

// ---- HQ's targets -------------------------------------------------------------

export type Targets = { year: number; contacted: number; leads: number; converted: number; convertedKrw: number };
type TargetField = keyof Targets;
const FIELDS: TargetField[] = ["year", "contacted", "leads", "converted", "convertedKrw"];
const okYear = (n: number) => Number.isInteger(n) && n >= 2020 && n <= 2100;
const okCount = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1_000_000;
const okKrw = (n: number) => Number.isFinite(n) && n > 0 && n < 1e15;
const valid = (k: TargetField, n: number) => (k === "year" ? okYear(n) : k === "convertedKrw" ? okKrw(n) : okCount(n));

/** The stored targets; each missing or bad value falls back to HQ's draft. */
export function parseTargets(raw: string | null): Targets {
  let j: Record<string, unknown> = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const out = { ...GLOBAL_TARGETS } as Targets;
  for (const k of FIELDS) if (typeof j[k] === "number" && valid(k, j[k] as number)) out[k] = j[k] as number;
  return out;
}

/** The targets form: whole numbers; the KRW amount may carry dots or commas. */
export function parseTargetsForm(f: Record<string, string | undefined>): { ok: true; targets: Targets } | { ok: false; errors: TargetField[] } {
  const errors: TargetField[] = [];
  const out = {} as Targets;
  for (const k of FIELDS) {
    const raw = (f[k] ?? "").trim();
    const n = k === "convertedKrw" ? parseIdr(raw.replace(/^(₩|krw)\s*/i, "")) ?? NaN : /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (typeof n !== "number" || !valid(k, n)) errors.push(k);
    else out[k] = n;
  }
  return errors.length ? { ok: false, errors } : { ok: true, targets: out };
}
