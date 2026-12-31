// lib/sales/followboard.ts — the Non-Sales home page: what has to be followed
// up, when, and by whom. It takes the place of the potential revenue on the
// Sales home page. Pure.
import { dueGroup, type BoardLead } from "./board";
import { isActive } from "./lead";

export const FOLLOW_COLUMNS = ["overdue", "today", "week", "later", "nodate"] as const;
export type FollowColumn = (typeof FOLLOW_COLUMNS)[number];

/** Won deals are done; a lead nobody contacted yet counts once it has a date. */
const toFollow = (l: BoardLead) => l.statusId !== "won" && (!!l.followUpOn || isActive(l.statusId));

export function followBoard(all: BoardLead[], today: string) {
  const leads = all.filter(toFollow).sort((a, b) => (a.followUpOn ?? "").localeCompare(b.followUpOn ?? "") || a.org.localeCompare(b.org));
  const columnOf = (l: BoardLead): FollowColumn => { const g = dueGroup(l.followUpOn, today); return g === "next" ? "later" : g; };
  const columns = FOLLOW_COLUMNS.map((id) => ({ id, leads: leads.filter((l) => columnOf(l) === id) }));
  const people = new Map<string, { name: string; n: number; late: number }>();
  for (const l of leads) {
    const p = people.get(l.picName) ?? { name: l.picName, n: 0, late: 0 };
    people.set(l.picName, { ...p, n: p.n + 1, late: p.late + (columnOf(l) === "overdue" ? 1 : 0) });
  }
  return {
    columns, total: leads.length,
    active: leads.filter((l) => isActive(l.statusId)).length,
    noPic: leads.filter((l) => !l.picName).length,
    /** Has both a PIC and a date. */
    ready: leads.filter((l) => l.picName && l.followUpOn).length,
    /** What cannot wait: overdue or due today, the longest wait first. */
    first: columns.slice(0, 2).flatMap((c) => c.leads).slice(0, 3),
    /** Overdue, today and this week. */
    urgent: columns.slice(0, 3).flatMap((c) => c.leads),
    people: [...people.values()].sort((a, b) => Number(!a.name) - Number(!b.name) || b.late - a.late || b.n - a.n || a.name.localeCompare(b.name)),
  };
}
