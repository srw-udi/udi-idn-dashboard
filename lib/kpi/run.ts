// lib/kpi/run.ts — the figures on the Action AI page.
//
//   Official: every figure on the page is counted at T = the latest Slack post at
//   10:00 or 17:00 KST (lib/kpi/snapshots.ts), the time HQ reads the alert, so
//   the page and the post agree. A count at a given T never changes, so it is
//   kept in the Next/Vercel data cache without expiry; only the first view (or
//   /api/warm) after a new post waits for the query. The post before it is read
//   the same way, for comparison; it was the official count until the new post,
//   so it is normally cached already.
//
//   Quick look: Launchpad is also counted at the start of each hour,
//   stale-while-revalidate (a viewer gets the last finished count at once; when
//   it is older than REFRESH_SECONDS the next view recounts in the background).
//   The page shows it beside the official figures, never in their place. If the
//   quick look or the previous post fails, the page still shows the official count.
import { unstable_cache } from "next/cache";
import { hourCutoff } from "@/lib/format";
import { DATALABS_RUN } from "./datalabs";
import { liveIsNewer, pickOfficial } from "./snapshots";
import { funnelWeekly, trendDaily, recentSnapshots, qualityChain, type LatestSnapshot, type QualityRow } from "@/lib/lms/figures";
import type { DailyRow } from "./trend";
import type { CohortRow } from "./cohort";

export const REFRESH_SECONDS = 1800;

/** A Launchpad count at cutoff t (UTC literal). */
export type Count = { t: string; quality: QualityRow };

/** live = Launchpad read from the database; datalabs = the fixed Data Labs values (no LMS connection). */
export type Run = {
  t: string;                    // cutoff of the figures = the official Slack post, UTC literal
  snapshot: LatestSnapshot;     // that Slack post
  quality: QualityRow;
  trend: DailyRow[] | null;     // Launchpad per day; live only
  cohort: CohortRow[] | null;   // Launchpad funnel by sign-up week; live only
  computedAt: string;
  source: "live" | "datalabs";
  previous: Count | null;       // the official post before, for comparison
  live: Count | null;           // the hourly count, only when newer than t
};

export const hasLmsConnection = () => !!process.env.LMS_READONLY_DATABASE_URL;

export async function latestRun(): Promise<Run | null> {
  if (!hasLmsConnection()) return DATALABS_RUN;
  const rows = await recentSnapshots();
  const { current, previous } = pickOfficial(rows);
  const snapshot = current ?? rows[0];   // no post in a 10:00/17:00 slot yet: the newest run
  if (!snapshot) return null;
  const quiet = (what: string) => (e: unknown) => {
    console.error(`kpi: ${what} failed`, e);
    return null;
  };
  const [official, trend, cohort, before, hourly] = await Promise.all([
    qualityAt(snapshot.t),
    trendAt(snapshot.t),
    cohortAt(snapshot.t).catch(quiet("funnel by week")),
    previous ? qualityAt(previous.t).catch(quiet("previous post")) : null,
    hourlyCount().catch(quiet("hourly count")),
  ]);
  return {
    t: snapshot.t, snapshot, quality: official.quality, trend, cohort, computedAt: official.computedAt, source: "live",
    previous: previous && before ? { t: previous.t, quality: before.quality } : null,
    live: hourly && liveIsNewer(hourly.t, snapshot.t) ? { t: hourly.t, quality: hourly.quality } : null,
  };
}

async function countQuality(t: string) {
  const quality = await qualityChain(t);
  // RLS without a read grant returns empty tables, not an error. Fail loudly
  // so an empty count is never cached or shown.
  if (quality.launchpad.signups === 0) {
    throw new Error("quality chain read 0 sign-ups; check the read-only role's access (RLS)");
  }
  return { t, quality, computedAt: new Date().toISOString() };
}

// The cache key includes t; bump the version when the queries change, so an old result is not reused.
const qualityAt = unstable_cache(countQuality, ["kpi-official-quality-v1"], { revalidate: false, tags: ["kpi-official"] });
const trendAt = unstable_cache(trendDaily, ["kpi-official-trend-v1"], { revalidate: false, tags: ["kpi-official"] });
const cohortAt = unstable_cache(funnelWeekly, ["kpi-official-cohort-v1"], { revalidate: false, tags: ["kpi-official"] });

const hourlyCount = unstable_cache(
  async () => countQuality(hourCutoff(new Date())),
  ["kpi-hourly-v1"],
  { revalidate: REFRESH_SECONDS, tags: ["kpi-live"] },
);
