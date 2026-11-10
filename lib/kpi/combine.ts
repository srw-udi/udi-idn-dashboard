// lib/kpi/combine.ts — Action AI Track 1 KPIs, per the Data Labs "KPI Calculation
// Specification for the Launchpad Dashboard" (2026-11-09). Pure functions; the
// counts come in from lib/lms (Launchpad) and lib/kpi/legacy.ts (Legacy LMS).
//
//   total = live Launchpad value + fixed Legacy LMS value + fixed adjustment (§1, Step 10)
//   Started   = at least one completion record on a course step
//   Completed = finished the course AND holds an issued certificate (Level 2)
//   "Graduates" in the Slack post is Level 1 (no certificate needed): label it
//   "Course finishers", never "Completers".

export type Stage =
  | "signups"          // R
  | "starters"         // S
  | "reachedS2"        // S2
  | "finishers"        // E — Level 1, Slack "Graduates"
  | "completers"       // C — Level 2, holds a certificate
  | "validCompleters"  // L (= Lv today) — Level 3, working project link
  | "paired";          // people with all pre and post items answered

export const STAGES: Stage[] = ["signups", "starters", "reachedS2", "finishers", "completers", "validCompleters", "paired"];

export type Part = { launchpad: number | null; legacy: number; adjustment: number; total: number | null };
export type Combined = Record<Stage, Part>;

export function combine(
  launchpad: Partial<Record<Stage, number>>,
  legacy: Record<Stage, { legacy: number; adjustment: number }>,
): Combined {
  const out = {} as Combined;
  for (const s of STAGES) {
    const lp = launchpad[s] ?? null;
    const { legacy: lg, adjustment } = legacy[s];
    out[s] = { launchpad: lp, legacy: lg, adjustment, total: lp === null ? null : lp + lg + adjustment };
  }
  return out;
}

export type Snapshot = {
  lpParticipants: number; lpGraduates: number; lpCertificates: number;
  track1Participants: number; track1Graduates: number; track1Certificates: number;
  totalParticipants: number | null; totalGraduates: number | null;
};

/** The Slack post's totals: read as stored, never recounted (§1). */
export function alertTotals(s: Snapshot, certificateOverlap: number) {
  return {
    participants: s.totalParticipants,
    graduates: s.totalGraduates,
    certificates: s.lpCertificates + s.track1Certificates + certificateOverlap,
  };
}

const ratio = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : a / b);

/** §5 KPI formulas on the combined totals. */
export function kpis(c: Combined) {
  const t = (s: Stage) => c[s].total;
  return {
    startRate: ratio(t("starters"), t("signups")),                    // g1
    completionRate: ratio(t("completers"), t("signups")),             // C ÷ R
    completionOfStarters: ratio(t("completers"), t("starters")),      // C ÷ S
    session1Completion: ratio(t("reachedS2"), t("starters")),         // k1
    workingLinkRate: ratio(t("validCompleters"), t("completers")),    // k4
    workingPerSignup: ratio(t("validCompleters"), t("signups")),      // k5
    measurementRate: ratio(t("paired"), t("starters")),               // g2
  };
}

export type IssueId = "start" | "s1" | "mid" | "out" | "ver" | "cert";
export type Issue = { id: IssueId; n: number; base: number; rate: number; share: number };

/**
 * §6 Layer A: losses between funnel stages, ranked by people lost (not by rate).
 * Recalculated on every run, never fixed. `cert` is shown but never ranked;
 * `ver` is empty while Lv = L.
 */
export function rankIssues(c: Combined): { ranked: Issue[]; cert: Issue } {
  const v = (s: Stage) => c[s].total ?? 0;
  const R = v("signups"), S = v("starters"), S2 = v("reachedS2"), E = v("finishers"), C = v("completers");
  const L = v("validCompleters"), Lv = L;
  const all = R - Lv;
  const mk = (id: IssueId, n: number, base: number): Issue => ({
    id, n, base, rate: base ? n / base : 0, share: all ? n / all : 0,
  });
  const ranked = [mk("start", R - S, R), mk("s1", S - S2, S), mk("mid", S2 - E, S2), mk("out", C - L, C), mk("ver", L - Lv, L)]
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  return { ranked, cert: mk("cert", E - C, E) };
}

type PrePostSums = { paired: number; sumPre: number; sumPost: number };

/**
 * k3 learning gain (§5): (mean post − mean pre) ÷ (5 − mean pre), platforms
 * combined by summing person averages. Null without paired people.
 */
export function learningGain(
  lp: { launchpad: number; sumPre: number; sumPost: number },
  fixed: { legacy: PrePostSums; adjustment: PrePostSums },
): number | null {
  const paired = lp.launchpad + fixed.legacy.paired + fixed.adjustment.paired;
  const pre = lp.sumPre + fixed.legacy.sumPre + fixed.adjustment.sumPre;
  const post = lp.sumPost + fixed.legacy.sumPost + fixed.adjustment.sumPost;
  const den = 5 * paired - pre;
  return paired === 0 || den === 0 ? null : (post - pre) / den;
}

/** Published Data Labs benchmarks (§7, cutoff 2026-11-08). Replace when they publish new ones. */
export const BENCHMARKS = { g1: 0.8886, g2: 0.8604, k1: 0.8833, k3: 0.312, kq: 0.7906 } as const;

export type Status = "none" | "risk" | "watch" | "room" | "good";

/** §6 Layer B. "none" type = no benchmark, 50% is the minimum line. */
export function status(cur: number | null, bench: number | null, type: "goal" | "ref" | "none"): Status {
  if (cur === null) return "none";
  const at = (gap: number, line: number) => gap >= line - 1e-9;   // float-safe ≥
  if (bench === null || type === "none") {
    const gap = 0.5 - cur;
    if (at(gap, 0.1)) return "risk";
    if (at(gap, 0.03)) return "watch";
    return cur < 0.5 ? "room" : "good";
  }
  const gap = bench - cur;
  if (type === "goal") return at(gap, 0.03) ? "room" : "good";
  if (at(gap, 0.1)) return "risk";
  return at(gap, 0.03) ? "watch" : "good";
}
