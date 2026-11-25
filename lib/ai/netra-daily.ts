// lib/ai/netra-daily.ts — Netra's own token count per day. GET {AI_BASE_URL}/usage
// only gives the key's lifetime totals, so every reading the dashboard takes
// (each /admin view and each /api/warm, at most every 10 minutes) is kept as the
// first and last reading of its Jakarta day, in app_settings
// ("netra_usage_readings"). A day's usage is its last reading minus the day
// before's last; on the first day kept (or after a reset) it is counted from
// that day's first reading only, and marked partial.
//
// Pure: no Prisma, no fetch.

export type Counts = { input: number; output: number; cached: number; total: number };
export type Reading = Counts & { at: string };                 // ISO time of the reading
export type Readings = Record<string, { first: Reading; last: Reading }>;   // Jakarta day → readings

export const KEEP_DAYS = 40;

const dayOf = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);

export function recordReading(s: Readings, c: Counts, now: Date): Readings {
  const day = dayOf(now);
  const reading: Reading = { input: c.input, output: c.output, cached: c.cached, total: c.total, at: now.toISOString() };
  const next: Readings = { ...s, [day]: s[day] ? { first: s[day].first, last: reading } : { first: reading, last: reading } };
  const days = Object.keys(next).sort().slice(-KEEP_DAYS);
  return Object.fromEntries(days.map((d) => [d, next[d]]));
}

export type NetraDay = Counts & { day: string; since: string; partial: boolean };

/** Usage per Jakarta day, newest first. */
export function netraDaily(s: Readings): NetraDay[] {
  const days = Object.keys(s).sort();
  const out: NetraDay[] = [];
  days.forEach((day, i) => {
    const { first, last } = s[day];
    const prev = i > 0 ? s[days[i - 1]].last : null;
    const base = prev && last.total >= prev.total ? prev : first;   // counts went down: reset or new key
    const d = (k: keyof Counts) => Math.max(0, last[k] - base[k]);
    out.push({ day, input: d("input"), output: d("output"), cached: d("cached"), total: d("total"), since: base.at, partial: base === first });
  });
  return out.reverse();
}

const isReading = (v: unknown): v is Reading => {
  const r = v as Reading | null;
  return !!r && typeof r.at === "string" && [r.input, r.output, r.cached, r.total].every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0);
};

export function parseReadings(value: string | null): Readings {
  if (!value) return {};
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { return {}; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) =>
    /^\d{4}-\d{2}-\d{2}$/.test(k) && isReading((v as { first?: unknown })?.first) && isReading((v as { last?: unknown })?.last))) as Readings;
}
