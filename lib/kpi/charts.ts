// lib/kpi/charts.ts — the series behind the charts. Pure.
import type { QualityRow } from "@/lib/lms/figures";
import type { Stage } from "./combine";

type Fixed = { legacy: number; adjustment: number };
type LegacyLike = { quality: Record<Stage, Fixed>; sessions: readonly Fixed[] };

export type SessionPoint = { key: string; total: number; lost: number | null; kept: number | null };

/**
 * People reaching each session, both platforms: Session 1 = starters,
 * Session 2 = reached S2, Sessions 3–8 from the query's reach_s3…s8, then
 * course finishers. kept = share of the previous point that reached this one.
 */
export function sessionSeries(q: QualityRow, legacy: LegacyLike): SessionPoint[] {
  const add = (lp: number, f: Fixed) => lp + f.legacy + f.adjustment;
  const totals = [
    add(q.launchpad.starters, legacy.quality.starters),
    add(q.launchpad.reachedS2, legacy.quality.reachedS2),
    ...q.reach.map((lp, i) => add(lp, legacy.sessions[i])),
    add(q.launchpad.finishers, legacy.quality.finishers),
  ];
  const keys = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "finished"];
  return totals.map((total, i) => ({
    key: keys[i],
    total,
    lost: i === 0 ? null : totals[i - 1] - total,
    kept: i === 0 || totals[i - 1] === 0 ? null : total / totals[i - 1],
  }));
}

