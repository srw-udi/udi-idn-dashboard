// lib/ai/usage-store.ts — the AI usage log (ai_usage) and the key's own counts
// from the provider. The rules are in lib/ai/usage.ts. Writing never breaks an
// AI call: a failed insert (e.g. before the migration) is only logged.
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { aiConfig, type ChatAttempt } from "./chat";
import { parseKeyUsage, type Feature, type UsageRow } from "./usage";

/** onAttempt for chatJson, and flush() to await the writes before the request ends. */
export function usageRecorder(feature: Feature) {
  const writes: Promise<unknown>[] = [];
  return {
    onAttempt(a: ChatAttempt) {
      if (!hasDashboardDb()) return;
      writes.push(prisma.aiUsage.create({
        data: {
          feature, model: a.model, ok: a.ok, status: a.status, error: a.error?.slice(0, 300) ?? null,
          prompt: a.tokens?.prompt ?? 0, cached: a.tokens?.cached ?? 0, completion: a.tokens?.completion ?? 0, reasoning: a.tokens?.reasoning ?? 0,
          ms: a.ms, requestId: a.requestId,
        },
      }).catch((e) => console.error("ai: usage not recorded", e)));
    },
    flush: () => Promise.all(writes),
  };
}

export const USAGE_DAYS = 30;

/** The calls of the last 30 days, or null when they cannot be read (no database, no table yet). */
export async function recentUsage(now = new Date()): Promise<UsageRow[] | null> {
  if (!hasDashboardDb()) return null;
  try {
    return await prisma.aiUsage.findMany({
      where: { at: { gte: new Date(now.getTime() - USAGE_DAYS * 864e5) } },
      select: { at: true, feature: true, model: true, ok: true, prompt: true, cached: true, completion: true, reasoning: true, ms: true },
      orderBy: { at: "desc" }, take: 5000,
    });
  } catch (e) {
    console.error("ai: usage not readable", e);
    return null;
  }
}

/** GET {AI_BASE_URL}/usage: the key's lifetime tokens as the provider counts them (Netra). Kept 10 minutes. */
const keyUsageCached = unstable_cache(async () => {
  const cfg = aiConfig();
  if (!cfg) throw new Error("no AI provider");
  const res = await fetch(`${cfg.baseUrl}/usage`, { headers: { Authorization: `Bearer ${cfg.key}` }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new Error(`usage answered ${res.status}`);
  const u = parseKeyUsage(await res.json().catch(() => null));
  if (!u) throw new Error("usage was not the expected shape");
  return u;
}, ["ai-key-usage-v1"], { revalidate: 600 });

export async function keyUsage() {
  if (!aiConfig()) return null;
  return keyUsageCached().catch((e) => { console.error("ai: key usage failed", e); return null; });
}
