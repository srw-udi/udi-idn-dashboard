// lib/kpi/run.ts — the figures for the latest Slack run. The heavy quality-chain
// query runs once per cutoff and is kept in kpi_runs; the snapshot row itself is
// read live, so a new Slack run shows up on the next page view.
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { DATALABS_RUN } from "./datalabs";
import { latestSnapshot, qualityChain, type LatestSnapshot, type QualityRow } from "@/lib/lms/figures";

/** live = Launchpad read now; datalabs = the fixed Data Labs values (no LMS connection). */
export type Run = { snapshot: LatestSnapshot; quality: QualityRow; computedAt: string; source: "live" | "datalabs" };

export const hasLmsConnection = () => !!process.env.LMS_READONLY_DATABASE_URL;

export async function latestRun(): Promise<Run | null> {
  if (!hasLmsConnection()) return DATALABS_RUN;
  const snapshot = await latestSnapshot();
  if (!snapshot) return null;
  if (!hasDashboardDb()) {
    // No dashboard database yet: compute every time, nothing is kept.
    const quality = await qualityChain(snapshot.t);
    assertRead(snapshot, quality);
    return { snapshot, quality, computedAt: new Date().toISOString(), source: "live" };
  }
  const hit = await prisma.kpiRun.findUnique({ where: { t: snapshot.t } });
  if (hit) {
    const p = hit.payload as unknown as { quality: QualityRow };
    return { snapshot, quality: p.quality, computedAt: hit.computedAt.toISOString(), source: "live" };
  }
  const quality = await qualityChain(snapshot.t);
  assertRead(snapshot, quality);
  const row = await prisma.kpiRun.upsert({
    where: { t: snapshot.t },
    create: { t: snapshot.t, takenAt: snapshot.takenAt, payload: { snapshot, quality } },
    update: {},
  });
  return { snapshot, quality, computedAt: row.computedAt.toISOString(), source: "live" };
}

// RLS without a read grant returns empty tables, not an error. Zero sign-ups
// next to a snapshot with thousands of participants is that, never a result:
// fail loudly and keep it out of the cache.
function assertRead(snapshot: LatestSnapshot, quality: QualityRow) {
  if (quality.launchpad.signups === 0 && snapshot.lpParticipants > 0) {
    throw new Error("quality chain read 0 sign-ups; check the read-only role's access (RLS)");
  }
}
