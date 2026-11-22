// lib/sales/summary.ts — the figures of one pipeline (Clients, Partners, RFPs)
// from its parsed deals: what the sheet's own Dashboard tab tried to count. Pure.
import type { Deal, Money, Outcome } from "./parse";

export type StatusCount = { label: string; key: string; outcome: Outcome; count: number };
export type MoneyTotal = { currency: Money["currency"]; open: number; won: number };
export type Summary = {
  totals: { all: number; open: number; won: number; dropped: number };
  statuses: StatusCount[];
  money: MoneyTotal[];
};

const OUTCOME_RANK: Record<Outcome, number> = { open: 0, won: 1, dropped: 2, none: 3 };

export function summarize(deals: Deal[]): Summary {
  const totals = { all: deals.length, open: 0, won: 0, dropped: 0 };
  const statuses = new Map<string, StatusCount & { order: number | null }>();
  const money = new Map<string, MoneyTotal>();

  for (const d of deals) {
    const o = d.status.outcome;
    if (o === "won") totals.won++;
    else if (o === "dropped") totals.dropped++;
    else totals.open++;                       // no status yet is still open work

    const s = statuses.get(d.status.key) ?? { label: d.status.label, key: d.status.key, outcome: o, order: d.status.order, count: 0 };
    s.count++;
    statuses.set(d.status.key, s);

    if (d.money && o !== "dropped") {
      const m = money.get(d.money.currency) ?? { currency: d.money.currency, open: 0, won: 0 };
      if (o === "won") m.won += d.money.amount;
      else m.open += d.money.amount;
      money.set(d.money.currency, m);
    }
  }

  const sorted = [...statuses.values()].sort((a, b) =>
    OUTCOME_RANK[a.outcome] - OUTCOME_RANK[b.outcome]
    || (a.order ?? Infinity) - (b.order ?? Infinity)
    || a.label.localeCompare(b.label));
  return { totals, statuses: sorted.map((s) => ({ label: s.label, key: s.key, outcome: s.outcome, count: s.count })), money: [...money.values()] };
}

/** Deals per label (segment, PIC, …), biggest first; the empty label last. */
export function byCount(deals: Deal[], labelOf: (d: Deal) => string): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const d of deals) m.set(labelOf(d), (m.get(labelOf(d)) ?? 0) + 1);
  return [...m].map(([label, count]) => ({ label, count }))
    .sort((a, b) => Number(!a.label) - Number(!b.label) || b.count - a.count || a.label.localeCompare(b.label));
}
