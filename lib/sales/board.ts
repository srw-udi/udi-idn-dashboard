// lib/sales/board.ts — the leads behind Home, Follow-ups and Insights, and who
// to contact when (Indonesia Sales Dashboard brief, December 2026). Pure.
import { parseDay, parseWinRate } from "./global";
import { CHANNELS, isActive, type Channel } from "./lead";
import { planDay, weekOf } from "./week";

export type LastUpdate = { onDay: string; channel: string; text: string };
/** A lead as the boards need it: no contact details. Days are YYYY-MM-DD in Jakarta. */
export type BoardLead = {
  id: string; org: string; project: string; pipeline: string; statusId: string; pillar: string; industry: string; leadType: string;
  krw: number | null; local: number | null; winRate: number | null;
  closeOn: string | null; endOn: string | null; createdOn: string; followUpOn: string | null;
  nextStep: string; picName: string; picEmail: string; last: LastUpdate | null;
};

const DAY = 86_400_000;
const at = (d: string) => Date.parse(d + "T00:00:00Z");
export const addDays = (d: string, n: number) => new Date(at(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((at(b) - at(a)) / DAY);

export const DUE_GROUPS = ["overdue", "today", "week", "next", "later"] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];

export function dueGroup(d: string | null, today: string): DueGroup | "nodate" {
  if (!d) return "nodate";
  if (d < today) return "overdue";
  if (d === today) return "today";
  const { end } = weekOf(today);
  return d <= end ? "week" : d <= addDays(end, 7) ? "next" : "later";
}

/** Overdue first, then today, this week, next week and later; soonest first inside each. */
export function followGroups(leads: BoardLead[], today: string) {
  const sorted = [...leads].sort((a, b) => (a.followUpOn ?? "").localeCompare(b.followUpOn ?? "") || a.org.localeCompare(b.org));
  return {
    groups: DUE_GROUPS.map((id) => ({ id, leads: sorted.filter((l) => dueGroup(l.followUpOn, today) === id) })).filter((g) => g.leads.length > 0),
    noDate: leads.filter((l) => !l.followUpOn).length,
  };
}

export const QUIET_DAYS = 14;
/** An active lead with no update for 14 days; without any update, since it came in. */
export const isQuiet = (l: BoardLead, today: string) => isActive(l.statusId) && daysBetween(l.last?.onDay ?? l.createdOn, today) >= QUIET_DAYS;

export const nextDue = (leads: BoardLead[], today: string): string | null =>
  leads.map((l) => l.followUpOn).filter((d): d is string => !!d && d > today).sort()[0] ?? null;

// ---- one line after every call, meeting or e-mail ------------------------------

export const MAX_UPDATE = 1000;
export type UpdateInput = { text: string; channel: Channel | ""; nextStep: string; nextOn: string | null; winRate: number | null };
export type UpdateField = "text" | "nextOn" | "winRate";

/** What a member typed. No date = no next follow-up; no win rate = it stays as it was. */
export function parseUpdate(f: Record<string, string | undefined>, today: string, weekends: boolean):
  { ok: true; update: UpdateInput } | { ok: false; errors: UpdateField[] } {
  const clean = (s?: string) => (s ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_UPDATE);
  const errors: UpdateField[] = [];
  const text = clean(f.text), rawDay = clean(f.nextOn);
  const day = rawDay ? parseDay(rawDay) : null;
  const winRate = parseWinRate(clean(f.winRate));
  if (!text) errors.push("text");
  if (rawDay && (!day || Number.isNaN(at(day)) || day < today)) errors.push("nextOn");
  if (winRate === undefined) errors.push("winRate");
  if (errors.length) return { ok: false, errors };
  const channel = (CHANNELS as readonly string[]).includes(f.channel ?? "") ? (f.channel as Channel) : "";
  return { ok: true, update: { text, channel, nextStep: clean(f.nextStep), nextOn: day && planDay(day, weekends), winRate: winRate ?? null } };
}
