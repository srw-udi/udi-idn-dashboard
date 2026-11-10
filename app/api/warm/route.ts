// /api/warm — computes the figures for the latest Slack run ahead of time, so
// nobody waits for the heavy query. Called by Vercel Cron (vercel.json) about
// 30 minutes after each Slack post; Vercel sends `Authorization: Bearer
// $CRON_SECRET` when CRON_SECRET is set.
import { latestRun } from "@/lib/kpi/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response(null, { status: 401 });
  }
  const started = Date.now();
  const run = await latestRun();
  return Response.json({ ok: true, t: run?.snapshot.t ?? null, source: run?.source ?? null, ms: Date.now() - started });
}
