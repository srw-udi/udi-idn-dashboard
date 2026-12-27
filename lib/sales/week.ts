// lib/sales/week.ts — who to contact this week. Members set the next contact
// date (the Global sheet's "Expected Follow-up Date", one field for both) and
// the PIC, a member of the dashboard. Pure.

/** Statuses still worth a contact; won, lost and dropped leads are done. */
export const ACTIVE = ["prospect", "contacted", "meeting", "proposal", "nurture"] as const;

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Monday to Sunday around a day (YYYY-MM-DD, already in Jakarta time). */
export function weekOf(today: string): { start: string; end: string } {
  const t = Date.parse(today + "T00:00:00Z");
  const back = (new Date(t).getUTCDay() + 6) % 7;      // days since Monday
  return { start: iso(t - back * DAY), end: iso(t + (6 - back) * DAY) };
}

/** The seven days, Monday to Sunday, of the week a day is in. */
export const weekDays = (today: string): string[] =>
  Array.from({ length: 7 }, (_, i) => iso(Date.parse(weekOf(today).start + "T00:00:00Z") + i * DAY));

const isWeekend = (d: string) => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());

/** Which days follow-ups are planned on: Monday to Friday unless members switched the weekend on. */
export const parseWeekends = (v: string | null) => v === "1";

/** A weekend day moves to the Monday after it, unless the weekend counts too. */
export function planDay(d: string, weekends: boolean): string {
  if (weekends || !isWeekend(d)) return d;
  const t = Date.parse(d + "T00:00:00Z");
  return iso(t + (new Date(t).getUTCDay() === 6 ? 2 : 1) * DAY);
}

/** The days of the week strip. A weekend day that is today or still has something on it always shows, so nothing is hidden. */
export const stripDays = (today: string, weekends: boolean, byDay: Record<string, number>): string[] =>
  weekDays(today).filter((d) => weekends || !isWeekend(d) || d === today || (d > today && (byDay[d] ?? 0) > 0));

export type Bucket = "late" | "week" | "later" | "unscheduled";

/** Late = the contact date has passed; week = today to Sunday; null for closed leads. */
export function bucketOf(l: { statusId: string; followUpOn: string | null }, today: string): Bucket | null {
  if (!(ACTIVE as readonly string[]).includes(l.statusId)) return null;
  if (!l.followUpOn) return "unscheduled";
  if (l.followUpOn < today) return "late";
  return l.followUpOn <= weekOf(today).end ? "week" : "later";
}

const local = (email: string) => email.split("@")[0].toLowerCase();

/** "dinda@udimpact.ai" → "Dinda"; "sandy.wicaksono@…" → "Sandy Wicaksono". */
export const memberName = (email: string) =>
  local(email).split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/**
 * The member a sheet's PIC means: its e-mail when that is a member, else the
 * member whose e-mail starts with the PIC's first name (one only; an exact
 * local part wins). "" when it cannot tell: the PIC then stays as text.
 */
export function picMatch(name: string, email: string, members: string[]): string {
  const ms = members.map((m) => m.toLowerCase());
  if (email && ms.includes(email.toLowerCase())) return email.toLowerCase();
  const first = name.trim().toLowerCase().split(/\s+/)[0];
  if (!first) return "";
  const exact = ms.filter((m) => local(m) === first);
  if (exact.length === 1) return exact[0];
  const starts = ms.filter((m) => local(m).split(/[._-]/)[0] === first);
  return starts.length === 1 ? starts[0] : "";
}

/** Today in Jakarta, YYYY-MM-DD. */
export const todayJakarta = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
