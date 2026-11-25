// lib/ai/usage-store.ts — the AI usage log (ai_usage) and the key's own counts
// from the provider. The rules are in lib/ai/usage.ts. Writing never breaks an
// AI call: a failed insert (e.g. before the migration) is only logged.
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { aiConfig, type ChatAttempt } from "./chat";
import { parseKeyUsage, type Feature, type UsageRow } from "./usage";
import { netraDaily, parseReadings, recordReading, type NetraDay } from "./netra-daily";

/** onAttempt for chatJson, and flush() to await the writes before the request ends. */
export function usageRecorder(feature: Feature, user: string | null = null) {
  const writes: Promise<unknown>[] = [];
  return {
    onAttempt(a: ChatAttempt) {
      if (!hasDashboardDb()) return;
      writes.push(prisma.aiUsage.create({
        data: {
          feature, model: a.model, ok: a.ok, status: a.status, error: a.error?.slice(0, 300) ?? null,
          prompt: a.tokens?.prompt ?? 0, cached: a.tokens?.cached ?? 0, completion: a.tokens?.completion ?? 0, reasoning: a.tokens?.reasoning ?? 0,
          ms: a.ms, requestId: a.requestId, user,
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
      select: { at: true, feature: true, model: true, ok: true, prompt: true, cached: true, completion: true, reasoning: true, ms: true, user: true },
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
  return { ...u, fetchedAt: new Date().toISOString() };
}, ["ai-key-usage-v2"], { revalidate: 600 });

const READINGS_KEY = "netra_usage_readings";

/**
 * Keeps the reading as its Jakarta day's first or last (lib/ai/netra-daily.ts),
 * timed when it was fetched; a cached reading already kept is not written again.
 */
async function keepReading(u: { input: number; output: number; cached: number; total: number; fetchedAt: string }) {
  if (!hasDashboardDb()) return parseReadings(null);
  const row = await prisma.setting.findUnique({ where: { key: READINGS_KEY } });
  const readings = parseReadings(row?.value ?? null);
  const latest = Object.values(readings).map((d) => d.last.at).sort().at(-1);
  if (latest && latest >= u.fetchedAt) return readings;
  const next = recordReading(readings, u, new Date(u.fetchedAt));
  const value = JSON.stringify(next);
  await prisma.setting.upsert({ where: { key: READINGS_KEY }, create: { key: READINGS_KEY, value, updatedBy: "netra" }, update: { value, updatedBy: "netra" } });
  return next;
}

/** The key's lifetime counts from Netra and its usage per Jakarta day, or null. Never throws. */
export async function keyUsage(): Promise<{ lifetime: Awaited<ReturnType<typeof keyUsageCached>>; daily: NetraDay[] } | null> {
  if (!aiConfig()) return null;
  try {
    const lifetime = await keyUsageCached();
    const readings = await keepReading(lifetime).catch((e) => { console.error("ai: Netra reading not kept", e); return parseReadings(null); });
    return { lifetime, daily: netraDaily(readings) };
  } catch (e) {
    console.error("ai: key usage failed", e);
    return null;
  }
}

/** One person's chat rows this month (Jakarta), for their spend in the chat panel. */
export async function userUsageThisMonth(user: string, now = new Date()): Promise<UsageRow[]> {
  if (!hasDashboardDb()) return [];
  const jakarta = new Date(now.getTime() + 7 * 3600e3);
  const monthStart = new Date(Date.UTC(jakarta.getUTCFullYear(), jakarta.getUTCMonth(), 1) - 7 * 3600e3);
  return prisma.aiUsage.findMany({
    where: { user, at: { gte: monthStart } },
    select: { at: true, feature: true, model: true, ok: true, prompt: true, cached: true, completion: true, reasoning: true, ms: true, user: true },
  });
}
