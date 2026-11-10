// scripts/verify-kpi.ts — checks this dashboard's numbers against the two
// references before anyone trusts them. Read-only. Run: npm run verify:kpi
//
//   1. Spec §8: the quality chain at T = 2026-11-08 08:00:54 must equal the
//      Data Labs Launchpad column exactly.
//   2. Slack: the latest ops_run_snapshots row, and the Slack query recounted at
//      its taken_at, must agree; the dashboard's totals must equal the post.
import { config } from "dotenv";

// Same files as `next dev`: .env.local first, then .env (shell variables win over both).
config({ path: [".env.local", ".env"], quiet: true });
import { closeLms } from "@/lib/lms/client";
import { latestSnapshot, qualityChain, slackRecount } from "@/lib/lms/figures";
import { alertTotals, combine } from "@/lib/kpi/combine";
import { LEGACY } from "@/lib/kpi/legacy";

let failed = 0;
const check = (label: string, got: unknown, want: unknown) => {
  const ok = String(got) === String(want);
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "DIFF"} ${label.padEnd(44)} got ${got}  want ${want}`);
};

async function main() {
  console.log("== 1. Spec §8 at 2026-11-08 08:00:54 UTC ==");
  const q = await qualityChain("2026-11-08 08:00:54");
  check("Track 1 programs", q.t1Programs, "8,10,12,13");
  check("accounts", q.accounts, 7451);
  check("sign-ups (people)", q.launchpad.signups, 7221);
  check("starters", q.launchpad.starters, 4689);
  check("reached Session 2", q.launchpad.reachedS2, 3580);
  check("course finishers", q.launchpad.finishers, 1693);
  check("completers (with certificate)", q.launchpad.completers, 1552);
  check("paired pre and post", q.launchpad.paired, 1991);
  check("reach S3..S8", q.reach.join(","), "3491,2657,2331,2210,2153,2123");
  check("sum pre", q.sumPre.toFixed(4), "7281.0667");
  check("sum post", q.sumPost.toFixed(4), "7719.3333");
  const c8 = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  check("total starters", c8.starters.total, 7403);
  check("total completers", c8.completers.total, 3446);

  console.log("\n== 2. Latest Slack run ==");
  const s = await latestSnapshot();
  if (!s) throw new Error("ops_run_snapshots is empty");
  console.log(`taken_at ${s.takenAt} UTC  ->  T ${s.t}`);
  const re = await slackRecount(s.takenAt);
  check("Slack query recount: participants", re.participants, s.lpParticipants);
  check("Slack query recount: graduates", re.graduates, s.lpGraduates);
  check("Slack query recount: certificates", re.certificates, s.lpCertificates);
  const a = alertTotals(s, LEGACY.alert.certificateOverlap);
  console.log(`dashboard alert totals: participants ${a.participants} · graduates ${a.graduates} · certificates ${a.certificates}`);

  const qs = await qualityChain(s.t);
  check("quality sign-ups = Slack Launchpad participants", qs.launchpad.signups, s.lpParticipants);
  check("quality finishers = Slack Launchpad graduates", qs.launchpad.finishers, s.lpGraduates);
  const c = combine({ ...qs.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  check("quality total sign-ups = Slack total participants", c.signups.total, s.totalParticipants);
  check("quality total finishers = Slack total graduates", c.finishers.total, s.totalGraduates);
  console.log(`\nAt T: sign-ups ${c.signups.total} · starters ${c.starters.total} · completers ${c.completers.total}`);
  console.log(failed ? `\n${failed} check(s) differ.` : "\nAll checks match.");
}

main()
  .catch((e) => { console.error(e); failed++; })
  .finally(async () => { await closeLms(); process.exit(failed ? 1 : 0); });
