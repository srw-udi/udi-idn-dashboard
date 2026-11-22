// lib/kpi/legacy.ts — the Legacy LMS (LMS 1.0) half of every figure, as fixed
// values. Source: Data Labs, "ActionAI_LMS1_Summary_Statistics_EN.xlsx",
// sheet "Combine with Launchpad", cutoff 2026-11-08 17:00 KST (08:00:54 UTC).
//
//   Legacy LMS takes no new applications since 2026-10-16, so these values stay;
//   only the adjustments move a little as Legacy learners join Launchpad (overlap
//   41 on 2026-11-02, 43 on 2026-11-08). Replace them when Data Labs sends a new
//   file. Do not connect to Legacy LMS.
import type { Stage } from "./combine";

export type LegacyRow = { legacy: number; adjustment: number };

export const LEGACY = {
  asOf: "2026-11-08T08:00:54Z",
  source: "Data Labs · LMS1 Summary Statistics · Combine with Launchpad",
  quality: {
    signups:         { legacy: 3511, adjustment: 0 },
    starters:        { legacy: 2705, adjustment: 9 },
    reachedS2:       { legacy: 2378, adjustment: 8 },
    finishers:       { legacy: 2110, adjustment: 6 },
    completers:      { legacy: 1885, adjustment: 9 },
    validCompleters: { legacy: 833,  adjustment: 1 },
    paired:          { legacy: 2109, adjustment: 6 },
  } satisfies Record<Stage, LegacyRow>,
  // People reaching Sessions 3–8 (Combine with Launchpad sheet). Sessions 1–2 are
  // starters and reachedS2 in `quality`.
  sessions: [
    { legacy: 2356, adjustment: 8 }, { legacy: 2313, adjustment: 7 }, { legacy: 2271, adjustment: 6 },
    { legacy: 2225, adjustment: 6 }, { legacy: 2211, adjustment: 6 }, { legacy: 2204, adjustment: 6 },
  ],
  // Pre/post sums of person averages (spec §8), Legacy LMS + adjustment, for k3.
  prePost: { legacy: { paired: 2109, sumPre: 7621.2, sumPost: 8327.9333 }, adjustment: { paired: 6, sumPre: 20.3, sumPost: 22.1667 } },
  alert: {
    // Total certificates is not stored in ops_run_snapshots: lp + track1 − people
    // holding one on both platforms (2 at the cutoff).
    certificateOverlap: -2,
  },
  // Launchpad valid completers come from the Data Labs link check (spec Step 9),
  // refreshed about weekly. Not in the SQL; this is their published value.
  launchpadValidCompleters: { value: 458, asOf: "2026-11-08T08:00:54Z" },
} as const;
