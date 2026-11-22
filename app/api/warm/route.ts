// /api/warm — refreshes the hourly count without a viewer (lib/kpi/run.ts:
// a stale count is recounted in the background). Called by Vercel Cron
// (vercel.json; Hobby allows each job once a day) and, for hourly freshness,
// by any external scheduler with `Authorization: Bearer $CRON_SECRET`.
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
