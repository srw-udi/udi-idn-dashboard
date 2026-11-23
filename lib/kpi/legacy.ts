// lib/kpi/legacy.ts — the Legacy LMS (LMS 1.0) half of every figure, as fixed
// values. Source: Data Labs, "ActionAI_LegacyShare_FixedValues_EN_datalabs_v01.md"
// (2026-11-19), cutoff = Slack alert 2026-11-19 10:00 KST (01:00:12 UTC).
//   Those values are already net of people on both platforms, so they sit in
//   `legacy` with adjustment 0 (displayed = live Launchpad + legacy). Stages the
//   file does not give (validCompleters, paired, prePost) keep the 2026-11-08
//   values from "ActionAI_LMS1_Summary_Statistics_EN.xlsx".
//
//   Legacy LMS takes no new applications since 2026-10-16, so these values stay;
//   only the adjustments move a little as Legacy learners join Launchpad (overlap
//   41 on 2026-11-02, 43 on 2026-11-08). Replace them when Data Labs sends a new
//   file. Do not connect to Legacy LMS.
import type { Stage } from "./combine";

export type LegacyRow = { legacy: number; adjustment: number };

export const LEGACY = {
  asOf: "2026-11-19T01:00:12Z",
  source: "Data Labs · Legacy LMS Share: Fixed Values (v01)",
  quality: {
    signups:         { legacy: 3507, adjustment: 0 },
    starters:        { legacy: 2714, adjustment: 0 },
    reachedS2:       { legacy: 2385, adjustment: 0 },
    finishers:       { legacy: 2116, adjustment: 0 },
    completers:      { legacy: 1893, adjustment: 0 },
    validCompleters: { legacy: 833,  adjustment: 1 },
    paired:          { legacy: 2109, adjustment: 6 },
  } satisfies Record<Stage, LegacyRow>,
  // People reaching Sessions 3–8 (Combine with Launchpad sheet). Sessions 1–2 are
  // starters and reachedS2 in `quality`.
  sessions: [
    { legacy: 2363, adjustment: 0 }, { legacy: 2320, adjustment: 0 }, { legacy: 2277, adjustment: 0 },
    { legacy: 2231, adjustment: 0 }, { legacy: 2217, adjustment: 0 }, { legacy: 2210, adjustment: 0 },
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
