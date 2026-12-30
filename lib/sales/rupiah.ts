// lib/sales/rupiah.ts — the rupiah shown next to a won amount. For reading only:
// no won figure is computed from it. Pure.

/**
 * KRW per rupiah until members set a rate on the Global report. Read off HQ's
 * sheet: its won budgets are round rupiah amounts at this rate (₩2,212,000 = Rp28,000,000).
 */
export const HQ_RATE = 0.079;
export const shownRate = (rate: number | null) => rate ?? HQ_RATE;

/** The rupiah typed for a lead, else its won at the rate; null without a budget. */
export const idrOf = (l: { krw: number | null; local: number | null }, rate: number | null): number | null =>
  l.local ?? (l.krw === null ? null : Math.round(l.krw / shownRate(rate)));
