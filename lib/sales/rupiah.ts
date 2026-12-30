// lib/sales/rupiah.ts — the rupiah shown next to a won amount. For reading only:
// no won figure is computed from it. Pure; lib/sales/rupiah-rate.ts fetches.
//
//   Rate: Monday's reference rate, one for the whole week, so the numbers move
//         once a week. Without one: the rate members set, else HQ's.
import { weekOf } from "./week";

/** KRW per rupiah, read off HQ's sheet: its won budgets are round rupiah amounts at this rate (₩2,212,000 = Rp28,000,000). */
export const HQ_RATE = 0.079;

/** The rupiah typed for a lead, else its won at the rate (KRW per rupiah); null without a budget. */
export const idrOf = (l: { krw: number | null; local: number | null }, rate: number | null): number | null =>
  l.local ?? (l.krw === null ? null : Math.round(l.krw / (rate ?? HQ_RATE)));

/** week: its Monday. day: the day the rate is of. idr: rupiah for one won. at: when it was read (ISO). */
export type Weekly = { week: string; day: string; idr: number; at: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const okIdr = (n: unknown): n is number => typeof n === "number" && n > 1 && n < 1000;   // about 13; anything else is not this rate

export function parseWeekly(raw: string | null | undefined): Weekly | null {
  try {
    const w = JSON.parse(raw ?? "") as Weekly;
    return DAY.test(w.week) && DAY.test(w.day) && okIdr(w.idr) && !Number.isNaN(Date.parse(w.at)) ? { week: w.week, day: w.day, idr: w.idr, at: w.at } : null;
  } catch { return null; }
}

/** The Monday to ask for, or null when this week's rate is already here. */
export const mondayToFetch = (have: Weekly | null, today: string): string | null => {
  const monday = weekOf(today).start;
  return have && have.week >= monday ? null : monday;
};

/**
 * The service's answer for that Monday. It gives the last day published: on
 * Monday itself that is Friday until the evening (Jakarta), so it only counts
 * for its own week then. From Tuesday on, an older day means Monday was a holiday.
 */
export function readWeekly(body: unknown, monday: string, today: string, at: string): Weekly | null {
  const b = body as { date?: unknown; rates?: { IDR?: unknown } } | null;
  const day = b?.date, idr = b?.rates?.IDR;
  if (typeof day !== "string" || !DAY.test(day) || day > monday || !okIdr(idr)) return null;
  return { week: today > monday ? monday : weekOf(day).start, day, idr, at };
}

/** rate: KRW per rupiah. */
export type RpRate = { rate: number; from: "week" | "set" | "hq"; week: Weekly | null };
export const rpRate = (week: Weekly | null, set: number | null): RpRate =>
  week ? { rate: 1 / week.idr, from: "week", week } : set ? { rate: set, from: "set", week: null } : { rate: HQ_RATE, from: "hq", week: null };
