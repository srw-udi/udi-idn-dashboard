// lib/kpi/run.ts — the figures for the latest Slack run. The heavy queries run
// once per cutoff T (twice a day, after each Slack post) and are kept: in
// kpi_runs when the dashboard database exists, otherwise in the Next/Vercel
// data cache. The snapshot row itself is a cheap read on every view, so a new
// Slack run shows up at once; /api/warm computes it before anyone opens the page.
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { DATALABS_RUN } from "./datalabs";
import { trendDaily, latestSnapshot, qualityChain, type LatestSnapshot, type QualityRow } from "@/lib/lms/figures";
import type { DailyRow } from "./trend";

/** live = Launchpad read now; datalabs = the fixed Data Labs values (no LMS connection). */
export type Run = {
  snapshot: LatestSnapshot; quality: QualityRow; computedAt: string; source: "live" | "datalabs";
  trend: DailyRow[] | null;   // Launchpad per day; live only
};

export const hasLmsConnection = () => !!process.env.LMS_READONLY_DATABASE_URL;

export async function latestRun(): Promise<Run | null> {
  if (!hasLmsConnection()) return DATALABS_RUN;
  const snapshot = await latestSnapshot();
  if (!snapshot) return null;
  if (!hasDashboardDb()) {
    const c = await cachedCompute(snapshot);
    return { snapshot, quality: c.quality, trend: c.trend, computedAt: c.computedAt, source: "live" };
  }
  const hit = await prisma.kpiRun.findUnique({ where: { t: snapshot.t } });
  if (hit) {
    const p = hit.payload as unknown as { quality: QualityRow; trend?: DailyRow[] };
    return { snapshot, quality: p.quality, trend: p.trend ?? null, computedAt: hit.computedAt.toISOString(), source: "live" };
  }
  const [quality, trend] = await Promise.all([qualityChain(snapshot.t), trendDaily(snapshot.t)]);
  assertRead(snapshot, quality);
  const row = await prisma.kpiRun.upsert({
    where: { t: snapshot.t },
    create: { t: snapshot.t, takenAt: snapshot.takenAt, payload: { snapshot, quality, trend } },
    update: {},
  });
  return { snapshot, quality, trend, computedAt: row.computedAt.toISOString(), source: "live" };
}

// RLS without a read grant returns empty tables, not an error. Zero sign-ups
// next to a snapshot with thousands of participants is that, never a result:
// fail loudly and keep it out of the cache.
function assertRead(snapshot: LatestSnapshot, quality: QualityRow) {
  if (quality.launchpad.signups === 0 && snapshot.lpParticipants > 0) {
    throw new Error("quality chain read 0 sign-ups; check the read-only role's access (RLS)");
  }
}

type Computed = { quality: QualityRow; trend: DailyRow[]; computedAt: string };

// One computation at a time per T in this process (two people opening the page
// together share it), and the result kept in the data cache under T. A failed
// computation throws, so it is never cached.
const inFlight = new Map<string, Promise<Computed>>();

function cachedCompute(snapshot: LatestSnapshot): Promise<Computed> {
  const running = inFlight.get(snapshot.t);
  if (running) return running;
  const p = unstable_cache(
    async (): Promise<Computed> => {
      const [quality, trend] = await Promise.all([qualityChain(snapshot.t), trendDaily(snapshot.t)]);
      assertRead(snapshot, quality);
      return { quality, trend, computedAt: new Date().toISOString() };
    },
    ["kpi-run-v1", snapshot.t],   // bump v1 when the queries change, so old results are not reused
    { revalidate: false, tags: ["kpi-run"] },
  )().finally(() => inFlight.delete(snapshot.t));
  inFlight.set(snapshot.t, p);
  return p;
}
