// lib/lms/figures.ts — the live Launchpad half of the dashboard, read at the
// time of a Slack run (official) or at the start of the hour (quick look).
import { readOnly } from "./client";
import { LATEST_SNAPSHOT, QUALITY_CHAIN, RECENT_SNAPSHOTS, SLACK_LAUNCHPAD_COUNTS, TREND_DAILY, FUNNEL_DAILY } from "./sql";
import type { DailyRow, TrendKind } from "@/lib/kpi/trend";
import type { Snapshot, Stage } from "@/lib/kpi/combine";
import type { CohortDay } from "@/lib/kpi/cohort";

type Row = Record<string, string | number | null>;
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export type LatestSnapshot = Snapshot & { takenAt: string; t: string };

export async function latestSnapshot(): Promise<LatestSnapshot | null> {
  const [r] = await readOnly<Row>(LATEST_SNAPSHOT);
  return r ? toSnapshot(r) : null;
}

/** The last few Slack runs, newest first (lib/kpi/snapshots.ts picks the official ones). */
export async function recentSnapshots(): Promise<LatestSnapshot[]> {
  return (await readOnly<Row>(RECENT_SNAPSHOTS)).map(toSnapshot);
}

function toSnapshot(r: Row): LatestSnapshot {
  return {
    takenAt: String(r.taken_at), t: String(r.t),
    track1Participants: n(r.track1_participants)!, track1Graduates: n(r.track1_graduates)!,
    track1Certificates: n(r.track1_certificates)!, lpParticipants: n(r.lp_participants)!,
    lpGraduates: n(r.lp_graduates)!, lpCertificates: n(r.lp_certificates)!,
    totalParticipants: n(r.total_participants), totalGraduates: n(r.total_graduates),
  };
}

export type QualityRow = {
  t1Programs: string; accounts: number;
  launchpad: Omit<Record<Stage, number>, "validCompleters">;
  reach: number[];   // reach_s3 … reach_s8
  sumPre: number; sumPost: number;
};

/** Spec §4 at T (UTC literal, whole seconds). */
export async function qualityChain(t: string): Promise<QualityRow> {
  const [r] = await readOnly<Row>(QUALITY_CHAIN, [t]);
  return {
    t1Programs: String(r.t1_programs), accounts: n(r.accounts)!,
    launchpad: {
      signups: n(r.people)!, starters: n(r.started)!, reachedS2: n(r.reached_s2)!,
      finishers: n(r.course_completers)!, completers: n(r.certified_completers)!, paired: n(r.paired)!,
    },
    reach: ["reach_s3", "reach_s4", "reach_s5", "reach_s6", "reach_s7", "reach_s8"].map((k) => n(r[k])!),
    sumPre: n(r.sum_pre)!, sumPost: n(r.sum_post)!,
  };
}

/** The Slack query recounted at taken_at — must equal the snapshot's lp_* values. */
export async function slackRecount(takenAt: string) {
  const [r] = await readOnly<Row>(SLACK_LAUNCHPAD_COUNTS, [takenAt]);
  return { participants: n(r.participants)!, graduates: n(r.graduates)!, certificates: n(r.certificates)! };
}

/** Launchpad people per Jakarta day: signed up, started, completed (at T). */
export async function trendDaily(t: string): Promise<DailyRow[]> {
  const rows = await readOnly<Row>(TREND_DAILY, [t]);
  return rows.map((r) => ({ kind: String(r.kind) as TrendKind, day: String(r.day), n: n(r.n)! }));
}

/** Launchpad funnel by sign-up day (Jakarta) and campaign link, at T. */
export async function funnelDaily(t: string): Promise<CohortDay[]> {
  const rows = await readOnly<Row>(FUNNEL_DAILY, [t]);
  return rows.map((r) => ({
    day: String(r.day), campaignId: n(r.campaign_id), signups: n(r.people)!, starters: n(r.started)!, reachedS2: n(r.reached_s2)!,
    finishers: n(r.course_completers)!, completers: n(r.certified_completers)!,
  }));
}
