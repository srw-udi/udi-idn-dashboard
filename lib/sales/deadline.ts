// lib/sales/deadline.ts — the follow-up deadline of each lead on Accounts:
// overdue, today, the next 7 days or none. The deadline is follow_up_on, the
// same date as on Follow-ups. Days are YYYY-MM-DD in Jakarta. Pure.
import { addDays } from "./board";
import { STATUSES } from "./deals";

/** The quick filters; "" = all. */
export const DEADLINES = ["", "overdue", "today", "next7", "none"] as const;
export type Deadline = (typeof DEADLINES)[number];
export const isDeadline = (v: string): v is Deadline => (DEADLINES as readonly string[]).includes(v);

export type DatedLead = { id: string; org: string; statusId: string; followUpOn: string | null };

/** Won, lost or dropped: nothing left to follow up. Nurture is not closed, its date is when to get back to them. */
const isClosed = (statusId: string) => ["won", "dropped"].includes(STATUSES.find((s) => s.id === statusId)?.outcome ?? "open");

export function deadlineOf(l: Pick<DatedLead, "statusId" | "followUpOn">, today: string): Exclude<Deadline, ""> | "later" | "closed" {
  if (!l.followUpOn) return "none";
  if (isClosed(l.statusId)) return "closed";
  if (l.followUpOn < today) return "overdue";
  if (l.followUpOn === today) return "today";
  return l.followUpOn <= addDays(today, 7) ? "next7" : "later";
}

export const inDeadline = (l: DatedLead, f: Deadline, today: string) => !f || deadlineOf(l, today) === f;

export function deadlineCounts(leads: readonly DatedLead[], today: string): Record<Deadline, number> {
  const n: Record<Deadline, number> = { "": leads.length, overdue: 0, today: 0, next7: 0, none: 0 };
  for (const l of leads) { const d = deadlineOf(l, today); if (d !== "later" && d !== "closed") n[d]++; }
  return n;
}

/** The longest overdue first, then what comes next; closed leads after the open ones, and no deadline last. */
export function byDeadline<L extends DatedLead>(leads: readonly L[]): L[] {
  const rank = (l: L) => (!l.followUpOn ? 2 : isClosed(l.statusId) ? 1 : 0);
  return [...leads].sort((a, b) => rank(a) - rank(b) || (a.followUpOn ?? "").localeCompare(b.followUpOn ?? "") || a.org.localeCompare(b.org) || a.id.localeCompare(b.id));
}
