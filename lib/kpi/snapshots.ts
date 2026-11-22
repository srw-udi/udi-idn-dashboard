// lib/kpi/snapshots.ts — which cutoff the page's figures use. Pure functions.
//
//   HQ reads the Slack post at 10:00 and 17:00 KST, so every figure on the page
//   is counted at the time of the latest such post (official). The post before
//   it is shown for comparison, and the hourly count only as a quick look,
//   when it is newer than the official post. Times are UTC literals
//   ("YYYY-MM-DD HH:MI:SS"), as the LMS stores them.
import { utcToKst } from "@/lib/format";

/** UTC hours of the Slack posts: 01 = 10:00 KST, 08 = 17:00 KST. */
export const OFFICIAL_UTC_HOURS = ["01", "08"] as const;

export function isOfficialSlot(t: string): boolean {
  return (OFFICIAL_UTC_HOURS as readonly string[]).includes(t.slice(11, 13));
}

/** The newest post in an official slot, and the one before it. A manual rerun at another hour is ignored. */
export function pickOfficial<R extends { t: string }>(rows: R[]): { current: R | null; previous: R | null } {
  const slots = rows.filter((r) => isOfficialSlot(r.t)).sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
  return { current: slots[0] ?? null, previous: slots[1] ?? null };
}

/** The hourly count is worth showing only when its cutoff is after the official post. */
export function liveIsNewer(liveT: string, officialT: string): boolean {
  return liveT > officialT;
}

/** "today", "yesterday" or the KST date of t, as seen at `now` in KST. */
export function dayWord(t: string, now: Date): "today" | "yesterday" | string {
  const day = utcToKst(t).slice(0, 10);
  const today = new Date(now.getTime() + 9 * 3600_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (day === iso(today)) return "today";
  if (day === iso(new Date(today.getTime() - 86400_000))) return "yesterday";
  return day;
}
