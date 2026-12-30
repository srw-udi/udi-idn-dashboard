// lib/sales/home.ts — the numbers on the Sales home page: what the active leads
// are worth, when they should close, and which ones are hot. Pure.
import { addDays, daysBetween, type BoardLead } from "./board";
import { leadSales } from "./global";
import { isActive, tempOf } from "./lead";
import { idrOf } from "./rupiah";

export const potentialOf = (l: Pick<BoardLead, "krw" | "winRate">) => leadSales(l.krw, l.winRate);
/** The same in rupiah, for reading next to the won (lib/sales/rupiah.ts). */
export const potentialIdrOf = (l: Pick<BoardLead, "krw" | "local" | "winRate">, rate: number | null) => leadSales(idrOf(l, rate), l.winRate);
/** Fewer closed deals than this say nothing about the usual time to close. */
export const MIN_CLOSED = 5;

export type HomeNumbers = { potential: number; total: number; potentialIdr: number; totalIdr: number; active: number; withBudget: number; counted: number; closeDays: number | null; closed: number };

export function homeNumbers(leads: BoardLead[], today: string, rate: number | null = null): HomeNumbers {
  const active = leads.filter((l) => isActive(l.statusId));
  const yearAgo = addDays(today, -365);
  const days = leads.filter((l) => l.statusId === "won" && l.endOn && l.endOn >= yearAgo && l.endOn <= today && l.createdOn <= l.endOn).map((l) => daysBetween(l.createdOn, l.endOn!));
  return {
    potential: active.reduce((a, l) => a + (potentialOf(l) ?? 0), 0),
    total: active.reduce((a, l) => a + (l.krw ?? 0), 0),
    potentialIdr: active.reduce((a, l) => a + (potentialIdrOf(l, rate) ?? 0), 0),
    totalIdr: active.reduce((a, l) => a + (idrOf(l, rate) ?? 0), 0),
    active: active.length,
    withBudget: active.filter((l) => l.krw !== null).length,
    counted: active.filter((l) => potentialOf(l) !== null).length,
    closeDays: days.length >= MIN_CLOSED ? Math.round(days.reduce((a, d) => a + d, 0) / days.length) : null,
    closed: days.length,
  };
}

/** Hot leads, the largest potential revenue first; without a budget last. */
export const hotLeads = (leads: BoardLead[]) =>
  leads.filter((l) => tempOf(l) === "hot").sort((a, b) => (potentialOf(b) ?? -1) - (potentialOf(a) ?? -1) || a.org.localeCompare(b.org));

export const HORIZON_MONTHS = 3;
export type HorizonLead = { id: string; org: string; krw: number | null; local: number | null; winRate: number | null; closeOn: string | null; late: boolean; width: number };
/** id: YYYY-MM, or "later" / "nodate". */
export type HorizonColumn = { id: string; potential: number; potentialIdr: number; leads: HorizonLead[] };

/**
 * Active leads by the month they should close: this month and the next two,
 * later, and without a date. A date that passed stays in this month, marked
 * late. A bar's width is its value against the largest one.
 */
export function horizon(leads: BoardLead[], today: string, rate: number | null = null): HorizonColumn[] {
  const active = leads.filter((l) => isActive(l.statusId));
  const max = Math.max(1, ...active.map((l) => l.krw ?? 0));
  const [y, m] = today.split("-").map(Number);
  const months = Array.from({ length: HORIZON_MONTHS }, (_, i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7));
  const columnOf = (d: string | null) => (!d ? "nodate" : d.slice(0, 7) <= months[0] ? months[0] : months.includes(d.slice(0, 7)) ? d.slice(0, 7) : "later");
  return [...months, "later", "nodate"].map((id) => {
    const here = active.filter((l) => columnOf(l.closeOn) === id).sort((a, b) => (potentialOf(b) ?? -1) - (potentialOf(a) ?? -1) || (b.krw ?? 0) - (a.krw ?? 0) || a.org.localeCompare(b.org));
    return {
      id, potential: here.reduce((a, l) => a + (potentialOf(l) ?? 0), 0),
      potentialIdr: here.reduce((a, l) => a + (potentialIdrOf(l, rate) ?? 0), 0),
      leads: here.map((l) => ({ id: l.id, org: l.org, krw: l.krw, local: l.local, winRate: l.winRate, closeOn: l.closeOn, late: !!l.closeOn && l.closeOn < today, width: l.krw === null ? 0 : Math.max(4, Math.round((l.krw / max) * 100)) })),
    };
  });
}
