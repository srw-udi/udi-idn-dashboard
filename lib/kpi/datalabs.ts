// lib/kpi/datalabs.ts — the figures as Data Labs published them, for running
// without a Launchpad connection (no LMS_READONLY_DATABASE_URL). Source: KPI
// Legacy Share file of 2026-11-19 ("Launchpad part at the cutoff" column) and
// the Slack post of 2026-11-19 10:00 KST (ops_run_snapshots id 144). paired and
// the pre/post sums are the spec §4 SQL at the same cutoff, which reproduces
// every Launchpad figure in that file. Fixed values: the page says they are not live.
import type { Run } from "./run";

export const DATALABS_RUN: Run = {
  source: "datalabs",
  t: "2026-11-19 01:00:12",
  trend: null,   // Data Labs did not publish Launchpad by day
  cohort: null,
  previous: null,
  live: null,
  computedAt: "2026-11-19T01:00:12.000Z",
  snapshot: {
    takenAt: "2026-11-19 01:00:11.614000",
    t: "2026-11-19 01:00:12",
    track1Participants: 3554, track1Graduates: 2123, track1Certificates: 1897,
    lpParticipants: 7549, lpGraduates: 1737, lpCertificates: 1601,
    totalParticipants: 11056, totalGraduates: 3853,
  },
  quality: {
    t1Programs: "8,10,12,13",
    accounts: 7783,
    launchpad: { signups: 7549, starters: 4800, reachedS2: 3642, finishers: 1737, completers: 1601, paired: 2043 },
    reach: [3547, 2750, 2412, 2278, 2211, 2178],
    sumPre: 7471.8667,
    sumPost: 7932.1333,
  },
};
