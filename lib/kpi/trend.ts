// lib/kpi/trend.ts — the Trend charts: Launchpad people per week or month by
// the day they signed up, started (first completion record) and completed
// (certificate issued). Days are Jakarta dates from lib/lms TREND_DAILY. Pure.

export type TrendKind = "join" | "start" | "complete";
export type DailyRow = { kind: TrendKind; day: string; n: number };   // day = "YYYY-MM-DD"
export type Grain = "day" | "week" | "month";
export type Trend = { periods: string[]; series: Record<TrendKind, number[]> };

const KINDS: TrendKind[] = ["join", "start", "complete"];
const toDate = (d: string) => new Date(d + "T00:00:00Z");
const iso = (d: Date) => d.toISOString().slice(0, 10);

function periodOf(day: string, grain: Grain): string {
  if (grain === "day") return day;
  if (grain === "month") return day.slice(0, 7);
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));   // back to Monday
  return iso(d);
}

function nextPeriod(p: string, grain: Grain): string {
  if (grain === "month") {
    const [y, m] = p.split("-").map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  const d = toDate(p);
  d.setUTCDate(d.getUTCDate() + (grain === "day" ? 1 : 7));
  return iso(d);
}

/** Every period from the first record to the cutoff, empty ones included. */
export function bucketTrend(rows: DailyRow[], grain: Grain, cutoffDay: string): Trend {
  const series = { join: [], start: [], complete: [] } as Trend["series"];
  if (rows.length === 0) return { periods: [], series };
  const first = rows.reduce((a, r) => (r.day < a ? r.day : a), rows[0].day);
  const last = periodOf(cutoffDay, grain);
  const periods: string[] = [];
  for (let p = periodOf(first, grain); p <= last; p = nextPeriod(p, grain)) periods.push(p);
  const index = new Map(periods.map((p, i) => [p, i]));
  for (const k of KINDS) series[k] = periods.map(() => 0);
  for (const r of rows) {
    const i = index.get(periodOf(r.day, grain));
    if (i !== undefined) series[r.kind][i] += r.n;
  }
  return { periods, series };
}

/** Shown only when the days add up to the funnel's Launchpad totals. */
export function trendMatches(rows: DailyRow[], lp: { signups: number; starters: number; completers: number }): boolean {
  if (rows.length === 0) return false;
  const sum = (k: TrendKind) => rows.filter((r) => r.kind === k).reduce((n, r) => n + r.n, 0);
  return sum("join") === lp.signups && sum("start") === lp.starters && sum("complete") === lp.completers;
}

/** How many recent periods the Trend charts show per grain. */
export const WINDOW: Record<Grain, number> = { day: 30, week: 12, month: 12 };

/** The last n periods (all of them when there are fewer). */
export function lastPeriods(trend: Trend, n: number): Trend {
  const from = Math.max(0, trend.periods.length - n);
  return {
    periods: trend.periods.slice(from),
    series: {
      join: trend.series.join.slice(from),
      start: trend.series.start.slice(from),
      complete: trend.series.complete.slice(from),
    },
  };
}
