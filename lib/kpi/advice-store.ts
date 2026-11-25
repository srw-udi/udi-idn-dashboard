// lib/kpi/advice-store.ts — the AI suggestions in the dashboard database
// (ai_advice). The rules are in lib/kpi/advice.ts; this file reads, claims and
// writes. ensureAdvice runs from /api/warm right after each official Slack post
// (10:05 and 17:05 KST), so the model is asked about twice a day.
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { hasDashboardDb } from "@/lib/session";
import { aiConfig, chatJson } from "@/lib/ai/chat";
import { usageRecorder } from "@/lib/ai/usage-store";
import { utcToKst } from "@/lib/format";
import { actionScopes, lastDays } from "./actions";
import { adviceInput, advicePrompt, parseAdviceReply, shouldGenerate, type Advice } from "./advice";
import { trendMatches } from "./trend";
import type { Run } from "./run";
import { trackedLinkScopes } from "./links-store";

export type StoredAdvice = { t: string; model: string; at: Date; advice: Advice };

/**
 * The suggestions for this Slack post, or null (the page then shows the
 * standard text). `advice` is written only by a good reply, so while an admin
 * regenerates, or after that try failed, the last good suggestions stay.
 */
export async function adviceFor(t: string): Promise<StoredAdvice | null> {
  if (!hasDashboardDb()) return null;
  const row = await prisma.aiAdvice.findUnique({ where: { t } });
  if (!row?.advice) return null;
  return { t: row.t, model: row.model, at: row.updatedAt, advice: row.advice as unknown as Advice };
}

export type AdviceOutcome = "off" | "skipped" | "ready" | "failed";

/** Asks the model once per Slack post (again with `force`, for an admin). Two runs at once: only the one that claims the row asks. */
export async function ensureAdvice(run: Run, opts: { force?: boolean; now?: Date } = {}): Promise<AdviceOutcome> {
  const cfg = aiConfig();
  if (!cfg || !hasDashboardDb()) return "off";
  const row = await prisma.aiAdvice.findUnique({ where: { t: run.t }, select: { status: true, updatedAt: true } });
  if (!shouldGenerate(row, opts.now ?? new Date(), { force: opts.force })) return "skipped";
  const claimed = row
    ? (await prisma.aiAdvice.updateMany({ where: { t: run.t, updatedAt: row.updatedAt }, data: { status: "pending", error: null } })).count === 1
    : await prisma.aiAdvice.create({ data: { t: run.t, status: "pending", model: cfg.models[0] } }).then(() => true, () => false);
  if (!claimed) return "skipped";

  const scopes = actionScopes(run.quality, run.cohort);
  const trend = run.trend && trendMatches(run.trend, run.quality.launchpad) ? run.trend : null;
  const day = utcToKst(run.t).slice(0, 10);
  const last7 = trend
    ? { join: lastDays(trend, "join", day, 7)!, start: lastDays(trend, "start", day, 7)!, complete: lastDays(trend, "complete", day, 7)! }
    : null;
  const before = await prisma.aiAdvice.findFirst({ where: { status: "ready", t: { lt: run.t } }, orderBy: { t: "desc" }, select: { advice: true } });
  const input = adviceInput({
    t: run.t, all: scopes.all, camp: scopes.camp, last7,
    links: (await trackedLinkScopes(run).catch(() => [])).map((l) => ({ code: l.code, label: l.label, ...l.scope })),
    previousSummary: (before?.advice as unknown as Advice | null)?.summary.en ?? null,
  });
  const { system, user } = advicePrompt(input);
  const json = (v: unknown) => v as Prisma.InputJsonValue;
  try {
    const usage = usageRecorder("advice");
    const reply = await chatJson(cfg, system, user, { onAttempt: usage.onAttempt }).finally(usage.flush);
    const advice = parseAdviceReply(reply.json, input);
    if (!advice) throw new Error(`AI reply was missing a language or an action (${reply.model})`);
    await prisma.aiAdvice.update({ where: { t: run.t }, data: { status: "ready", model: reply.model, input: json(input), advice: json(advice) } });
    return "ready";
  } catch (e) {
    console.error("kpi: AI advice failed", e);
    // A failed regenerate keeps the row ready: its last good advice is still there.
    const kept = row?.status === "ready";
    await prisma.aiAdvice.update({ where: { t: run.t }, data: { status: kept ? "ready" : "failed", ...(kept ? {} : { input: json(input) }), error: String(e).slice(0, 500) } });
    return "failed";
  }
}
