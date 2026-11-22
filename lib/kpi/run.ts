// lib/kpi/run.ts — the figures on the Action AI page.
//
//   Launchpad is counted at T = the start of an hour and kept in the Next/Vercel
//   data cache, stale-while-revalidate: a viewer always gets the last finished
//   count at once; when it is older than REFRESH_SECONDS the next view starts a
//   new count in the background, and the view after that sees it. Only the very
//   first view after a deploy waits for the query. /api/warm (cron) does the same
//   without a viewer. The Slack snapshot is read live on every view (one row).
import { unstable_cache } from "next/cache";
import { hourCutoff } from "@/lib/format";
import { DATALABS_RUN } from "./datalabs";
import { trendDaily, latestSnapshot, qualityChain, type LatestSnapshot, type QualityRow } from "@/lib/lms/figures";
import type { DailyRow } from "./trend";

export const REFRESH_SECONDS = 1800;

/** live = Launchpad read from the database; datalabs = the fixed Data Labs values (no LMS connection). */
export type Run = {
  t: string;                    // cutoff of the figures, UTC literal
  snapshot: LatestSnapshot;     // the latest Slack post (its own time: snapshot.t)
  quality: QualityRow;
  trend: DailyRow[] | null;     // Launchpad per day; live only
  computedAt: string;
  source: "live" | "datalabs";
};

export const hasLmsConnection = () => !!process.env.LMS_READONLY_DATABASE_URL;

export async function latestRun(): Promise<Run | null> {
  if (!hasLmsConnection()) return DATALABS_RUN;
  const [snapshot, live] = await Promise.all([latestSnapshot(), liveFigures()]);
  if (!snapshot) return null;
  return { t: live.t, snapshot, quality: live.quality, trend: live.trend, computedAt: live.computedAt, source: "live" };
}

const liveFigures = unstable_cache(
  async () => {
    const t = hourCutoff(new Date());
    const [quality, trend] = await Promise.all([qualityChain(t), trendDaily(t)]);
    // RLS without a read grant returns empty tables, not an error. Fail loudly
    // so an empty count is never cached or shown.
    if (quality.launchpad.signups === 0) {
      throw new Error("quality chain read 0 sign-ups; check the read-only role's access (RLS)");
    }
    return { t, quality, trend, computedAt: new Date().toISOString() };
  },
  ["kpi-live-v2"],   // bump when the queries change, so an old result is not reused
  { revalidate: REFRESH_SECONDS, tags: ["kpi-live"] },
);
