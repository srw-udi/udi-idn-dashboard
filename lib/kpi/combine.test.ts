// Test values: Data Labs KPI Calculation Spec, Section 8 (cutoff 2026-11-08 08:00:54 UTC).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BENCHMARKS, alertTotals, combine, kpis, learningGain, rankIssues, status } from "./combine";
import { LEGACY } from "./legacy";

const launchpadAtCutoff = {
  signups: 7221, starters: 4689, reachedS2: 3580, finishers: 1693, completers: 1552,
  validCompleters: 458, paired: 1991,
};

test("quality chain: live Launchpad + fixed Legacy LMS + adjustment = Section 8 totals", () => {
  const c = combine(launchpadAtCutoff, LEGACY.quality);
  assert.equal(c.signups.total, 10732);
  assert.equal(c.starters.total, 7403);
  assert.equal(c.reachedS2.total, 5966);
  assert.equal(c.finishers.total, 3809);
  assert.equal(c.completers.total, 3446);
  assert.equal(c.validCompleters.total, 1292);
  assert.equal(c.paired.total, 4106);
  assert.deepEqual(c.starters, { launchpad: 4689, legacy: 2705, adjustment: 9, total: 7403 });
});

test("a missing Launchpad value gives no total rather than a Legacy-only one", () => {
  const { validCompleters, ...rest } = launchpadAtCutoff;
  void validCompleters;
  const c = combine(rest, LEGACY.quality);
  assert.equal(c.validCompleters.total, null);
  assert.equal(c.validCompleters.launchpad, null);
});

test("alert figures: Slack snapshot totals as stored, certificates = lp + track1 − overlap", () => {
  const a = alertTotals(
    { lpParticipants: 7221, lpGraduates: 1693, lpCertificates: 1552, track1Participants: 3554, track1Graduates: 2123,
      track1Certificates: 1897, totalParticipants: 10732, totalGraduates: 3809 },
    LEGACY.alert.certificateOverlap,
  );
  assert.deepEqual(a, { participants: 10732, graduates: 3809, certificates: 3447 });
  // Slack post of 2026-11-10 17:00 KST
  const b = alertTotals(
    { lpParticipants: 7239, lpGraduates: 1709, lpCertificates: 1570, track1Participants: 3554, track1Graduates: 2123,
      track1Certificates: 1897, totalParticipants: 10750, totalGraduates: 3825 },
    LEGACY.alert.certificateOverlap,
  );
  assert.deepEqual(b, { participants: 10750, graduates: 3825, certificates: 3465 });
});

test("alert totals missing from the snapshot stay missing", () => {
  const a = alertTotals(
    { lpParticipants: 1, lpGraduates: 1, lpCertificates: 1, track1Participants: 1, track1Graduates: 1,
      track1Certificates: 1, totalParticipants: null, totalGraduates: null },
    -2,
  );
  assert.equal(a.participants, null);
  assert.equal(a.graduates, null);
});

test("KPI formulas (Section 5)", () => {
  const k = kpis(combine(launchpadAtCutoff, LEGACY.quality));
  const r = (x: number | null) => (x === null ? null : Math.round(x * 10000) / 100);
  assert.equal(r(k.startRate), 68.98);            // g1
  assert.equal(r(k.completionRate), 32.11);       // C ÷ R
  assert.equal(r(k.completionOfStarters), 46.55); // C ÷ S
  assert.equal(r(k.session1Completion), 80.59);   // k1
  assert.equal(r(k.workingLinkRate), 37.49);      // k4
  assert.equal(r(k.workingPerSignup), 12.04);     // k5
  assert.equal(r(k.measurementRate), 55.46);      // g2
});

test("issue ranking (Layer A): by people lost, cert informational, Section 8 order", () => {
  const issues = rankIssues(combine(launchpadAtCutoff, LEGACY.quality));
  assert.deepEqual(issues.ranked.map(i => [i.id, i.n]), [["start", 3329], ["mid", 2157], ["out", 2154], ["s1", 1437]]);
  const pct = (x: number) => Math.round(x * 1000) / 10;
  assert.equal(pct(issues.ranked[0].rate), 31.0);
  assert.equal(pct(issues.ranked[0].share), 35.3);
  assert.equal(pct(issues.ranked[1].rate), 36.2);
  assert.equal(pct(issues.ranked[2].share), 22.8);
  assert.deepEqual([issues.cert.n, pct(issues.cert.rate)], [363, 9.5]);
  assert.equal(issues.ranked.some(i => i.id === "cert" || i.id === "ver"), false);
});

test("issue ranking is recalculated, not fixed: a different funnel gives a different order", () => {
  const c = combine({ ...launchpadAtCutoff, starters: 7000, reachedS2: 3000 }, LEGACY.quality);
  // S = 9,714, S2 = 5,386: Session 1 drop-off (4,328) now outranks "not started" (1,018)
  assert.equal(rankIssues(c).ranked[0].id, "s1");
});

test("k3 learning gain combines person sums across platforms (§5)", () => {
  const g = learningGain({ launchpad: 1991, sumPre: 7281.0667, sumPost: 7719.3333 }, LEGACY.prePost);
  assert.equal(Math.round(g! * 10000) / 100, 20.45);
});

test("stage status (Layer B) — Section 8 expectations", () => {
  const k = kpis(combine(launchpadAtCutoff, LEGACY.quality));
  assert.equal(status(k.startRate, BENCHMARKS.g1, "goal"), "room");
  assert.equal(status(k.measurementRate, BENCHMARKS.g2, "goal"), "room");
  assert.equal(status(k.session1Completion, BENCHMARKS.k1, "goal"), "room");
  assert.equal(status(k.workingLinkRate, null, "none"), "risk");
  assert.equal(status(null, null, "none"), "none");
  // edges
  assert.equal(status(0.86, 0.8886, "goal"), "good");      // gap 2.86 pts
  assert.equal(status(0.47, null, "none"), "watch");        // 3 pts under 50%
  assert.equal(status(0.48, null, "none"), "room");
  assert.equal(status(0.50, null, "none"), "good");
  assert.equal(status(0.70, 0.75, "ref"), "watch");
  assert.equal(status(0.60, 0.75, "ref"), "risk");
});
