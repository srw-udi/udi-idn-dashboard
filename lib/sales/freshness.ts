// lib/sales/freshness.ts — how fresh the Sales data is. The sheet is uploaded
// by hand in /admin/sales for now, so each Sales tab says when the latest
// upload was and whether it is still within the expected cadence (every 7 days
// unless members set another number in /sales/settings, app_settings
// "sales_upload_every"), or how many days past it. Information only.
//
// Pure: no Prisma.

export const DEFAULT_EVERY_DAYS = 7;
const MAX_EVERY_DAYS = 90;

const jakartaDay = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86400e3;

export type Freshness = { day: string; ageDays: number; behindDays: number };

/** The latest upload's Jakarta day, how many days ago, and how many days past the cadence (0 = within). Null without an upload. */
export function freshness(lastUpload: Date | null, now: Date, everyDays: number): Freshness | null {
  if (!lastUpload) return null;
  const day = jakartaDay(lastUpload);
  const ageDays = Math.max(0, dayNumber(jakartaDay(now)) - dayNumber(day));
  return { day, ageDays, behindDays: Math.max(0, ageDays - everyDays) };
}

const okEvery = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_EVERY_DAYS;

/** The stored cadence, else the weekly default. */
export function parseEvery(value: string | null): number {
  const n = Number(value ?? "");
  return value && okEvery(n) ? n : DEFAULT_EVERY_DAYS;
}

/** The settings form: whole days 1–90; blank = the default. */
export function parseEveryForm(v: string): { ok: true; days: number } | { ok: false } {
  const s = v.trim();
  if (!s) return { ok: true, days: DEFAULT_EVERY_DAYS };
  return /^\d+$/.test(s) && okEvery(Number(s)) ? { ok: true, days: Number(s) } : { ok: false };
}
