// scripts/verify-kpi.ts — checks this dashboard's numbers against the two
// references before anyone trusts them. Read-only. Run: npm run verify:kpi
//
//   1. Data Labs Legacy Share file (19 Nov): the quality chain at its cutoff
//      must equal the "Launchpad part" column, and + Legacy the "Data Labs total".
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
  console.log("== 1. Data Labs Legacy Share file, cutoff 2026-11-19 01:00:12 UTC ==");
  const q = await qualityChain("2026-11-19 01:00:12");
  check("Track 1 programs", q.t1Programs, "8,10,12,13");
  check("sign-ups (people)", q.launchpad.signups, 7549);
  check("starters", q.launchpad.starters, 4800);
  check("reached Session 2", q.launchpad.reachedS2, 3642);
  check("course finishers", q.launchpad.finishers, 1737);
  check("completers (with certificate)", q.launchpad.completers, 1601);
  check("reach S3..S8", q.reach.join(","), "3547,2750,2412,2278,2211,2178");
  const c19 = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  check("total sign-ups", c19.signups.total, 11056);
  check("total starters", c19.starters.total, 7514);
  check("total reached Session 2", c19.reachedS2.total, 6027);
  check("total course finishers", c19.finishers.total, 3853);
  check("total completers", c19.completers.total, 3494);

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
