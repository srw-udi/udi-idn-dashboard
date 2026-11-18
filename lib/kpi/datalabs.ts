// lib/kpi/datalabs.ts — the figures as Data Labs published them, for running
// without a Launchpad connection (no LMS_READONLY_DATABASE_URL). Source: KPI
// Calculation Specification §8 (Launchpad column) and the Slack post of
// 2026-11-08 17:00 KST. Fixed values: the page says they are not live.
import type { Run } from "./run";

export const DATALABS_RUN: Run = {
  source: "datalabs",
  t: "2026-11-08 08:00:54",
  trend: null,   // Data Labs did not publish Launchpad by day
  cohort: null,
  previous: null,
  live: null,
  computedAt: "2026-11-09T00:00:00.000Z",
  snapshot: {
    takenAt: "2026-11-08 08:00:53.000000",
    t: "2026-11-08 08:00:54",
    track1Participants: 3554, track1Graduates: 2123, track1Certificates: 1897,
    lpParticipants: 7221, lpGraduates: 1693, lpCertificates: 1552,
    totalParticipants: 10732, totalGraduates: 3809,
  },
  quality: {
    t1Programs: "8,10,12,13",
    accounts: 7451,
    launchpad: { signups: 7221, starters: 4689, reachedS2: 3580, finishers: 1693, completers: 1552, paired: 1991 },
    reach: [3491, 2657, 2331, 2210, 2153, 2123],
    sumPre: 7281.0667,
    sumPost: 7719.3333,
  },
};
