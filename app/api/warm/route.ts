// /api/warm — counts the new official Slack post and refreshes the hourly count
// without a viewer (lib/kpi/run.ts). Called by Vercel Cron at 10:05 and 17:05
// KST, just after each post (vercel.json; Hobby allows each job once a day) and,
// for hourly freshness, by any external scheduler with `Authorization: Bearer $CRON_SECRET`.
// Then the AI suggestions for that post, once per post (lib/kpi/advice-store.ts);
// a failed try is retried by the next call after 10 minutes. Then a reading of
// Netra's lifetime count, so every day has one even when nobody opens /admin.
import { latestRun } from "@/lib/kpi/run";
import { ensureAdvice } from "@/lib/kpi/advice-store";
import { rupiahRate } from "@/lib/sales/rupiah-rate";
import { keyUsage } from "@/lib/ai/usage-store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response(null, { status: 401 });
  }
  const started = Date.now();
  const run = await latestRun();
  const advice = run?.source === "live"
    ? await ensureAdvice(run).catch((e) => { console.error("kpi: AI advice failed", e); return "failed" as const; })
    : "off";
  const netra = await keyUsage();
  await rupiahRate().catch((e) => console.error("sales: rupiah rate failed", e));   // this week's, before anyone opens Sales
  return Response.json({ ok: true, t: run?.snapshot.t ?? null, source: run?.source ?? null, advice, netra: netra ? "read" : "off", ms: Date.now() - started });
}
