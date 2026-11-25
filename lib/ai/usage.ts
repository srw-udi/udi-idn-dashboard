// lib/ai/usage.ts — AI usage on the dashboard's provider key (Netra). Every
// chat call (lib/ai/chat.ts) is recorded in ai_usage with the tokens its reply
// reports; /admin sums the last 30 days. Netra replies carry tokens only, no
// money, so the cost is an estimate from the prices an admin enters (USD per
// million tokens, per model), optionally shown in rupiah at an admin-entered
// rate. GET /v1/usage gives the key's own lifetime token counts to compare.
//
// Pure: no Prisma, no fetch.

export type Tokens = { prompt: number; cached: number; completion: number; reasoning: number };
/** USD per million tokens. `cached` is the price of cached input (part of prompt). */
export type Price = { input: number; cached: number; output: number };
export type Prices = Record<string, Price>;
export type Feature = "advice" | "translate" | "chat";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** The `usage` of an OpenAI-compatible reply, or null when there is none. */
export function parseUsage(body: unknown): Tokens | null {
  const u = (body as { usage?: Record<string, unknown> } | null)?.usage;
  if (!u || typeof u !== "object") return null;
  const pd = u.prompt_tokens_details as Record<string, unknown> | undefined;
  const cd = u.completion_tokens_details as Record<string, unknown> | undefined;
  return {
    prompt: num(u.prompt_tokens),
    cached: num(pd?.cached_tokens),
    completion: num(u.completion_tokens),
    reasoning: num(cd?.reasoning_tokens ?? u.reasoning_tokens),
  };
}

/** The price of a model; "x:agents" uses x's price. Null until an admin enters one. */
export function priceFor(prices: Prices, model: string): Price | null {
  return prices[model] ?? prices[model.split(":")[0]] ?? null;
}

/** Estimated USD: uncached input, cached input and output at their per-million prices. */
export function estimateUsd(t: Tokens, p: Price): number {
  const cached = Math.min(t.cached, t.prompt);
  return ((t.prompt - cached) * p.input + cached * p.cached + t.completion * p.output) / 1_000_000;
}

const isPrice = (v: unknown): v is Price => {
  const p = v as Price | null;
  return !!p && [p.input, p.cached, p.output].every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0);
};

/** The stored prices (app_settings "ai_prices", JSON); anything malformed is left out. */
export function parsePrices(value: string | null): Prices {
  if (!value) return {};
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { return {}; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, p]) => isPrice(p))) as Prices;
}

/** "0,30" or "0.30" → 0.3; blank → undefined; anything else → NaN. */
const decimal = (v: string | undefined) => {
  const s = (v ?? "").trim().replace(",", ".");
  if (!s) return undefined;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

/** An admin's price row. All three blank removes the model's price (price null). Cached defaults to the input price. */
export function parsePriceForm(v: Record<string, string | undefined>): { ok: true; model: string; price: Price | null } | { ok: false } {
  const model = (v.model ?? "").trim();
  if (!model || model.length > 120) return { ok: false };
  const input = decimal(v.input), cached = decimal(v.cached), output = decimal(v.output);
  if (input === undefined && cached === undefined && output === undefined) return { ok: true, model, price: null };
  if (input === undefined || output === undefined || [input, cached ?? 0, output].some(Number.isNaN)) return { ok: false };
  return { ok: true, model, price: { input, cached: cached ?? input, output } };
}

/** Rupiah per USD an admin entered, or null. */
export function parseRate(value: string | null): number | null {
  const n = decimal(value ?? undefined);
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : null;
}

/** GET /v1/usage: the key's lifetime token counts (decimal strings), or null. */
export function parseKeyUsage(body: unknown): { input: number; output: number; cached: number; total: number; asOf: string | null } | null {
  const b = body as Record<string, unknown> | null;
  const n = (v: unknown) => (typeof v === "string" || typeof v === "number") && /^\d+$/.test(String(v)) ? Number(v) : NaN;
  if (!b) return null;
  const out = { input: n(b.input_tokens), output: n(b.output_tokens), cached: n(b.cached_tokens), total: n(b.total_tokens) };
  if (Object.values(out).some(Number.isNaN)) return null;
  return { ...out, asOf: typeof b.as_of === "string" ? b.as_of : null };
}

export type UsageRow = Tokens & { at: Date; feature: string; model: string; ok: boolean; ms: number; user?: string | null };

export type UsageSum = { key: string; calls: number; failed: number; prompt: number; cached: number; completion: number; usd: number; unpriced: number };

const empty = (key: string): UsageSum => ({ key, calls: 0, failed: 0, prompt: 0, cached: 0, completion: 0, usd: 0, unpriced: 0 });

/** Jakarta day of a call. */
const dayOf = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);

/**
 * Totals, by feature, by model and by Jakarta day (newest first). `unpriced`
 * counts calls with tokens whose model has no price yet, so the cost is known
 * to be incomplete.
 */
export function summarizeUsage(prices: Prices, rows: UsageRow[]) {
  const total = empty("total");
  const groups = { byFeature: new Map<string, UsageSum>(), byModel: new Map<string, UsageSum>(), byDay: new Map<string, UsageSum>(), byUser: new Map<string, UsageSum>() };
  for (const r of rows) {
    const p = priceFor(prices, r.model);
    const usd = p ? estimateUsd(r, p) : 0;
    const unpriced = !p && r.prompt + r.completion > 0 ? 1 : 0;
    const keys: [UsageSum, ...UsageSum[]] = [total,
      ...([["byFeature", r.feature], ["byModel", r.model], ["byDay", dayOf(r.at)], ...(r.user ? [["byUser", r.user] as const] : [])] as const).map(([g, k]) => {
        const m = groups[g];
        if (!m.has(k)) m.set(k, empty(k));
        return m.get(k)!;
      })];
    for (const s of keys) {
      s.calls += 1; s.failed += r.ok ? 0 : 1;
      s.prompt += r.prompt; s.cached += r.cached; s.completion += r.completion;
      s.usd += usd; s.unpriced += unpriced;
    }
  }
  const byKey = (m: Map<string, UsageSum>) => [...m.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  return { total, byFeature: byKey(groups.byFeature), byModel: byKey(groups.byModel), byDay: byKey(groups.byDay).reverse(), byUser: byKey(groups.byUser) };
}

/** One person's estimated spend today and this month (Jakarta), for the chat panel. */
export function userSpend(prices: Prices, rows: UsageRow[], user: string, now: Date) {
  const today = dayOf(now), month = today.slice(0, 7);
  let todayUsd = 0, monthUsd = 0, unpriced = false;
  for (const r of rows) {
    if (r.user !== user) continue;
    const d = dayOf(r.at);
    if (d.slice(0, 7) !== month) continue;
    const p = priceFor(prices, r.model);
    if (!p) { unpriced ||= r.prompt + r.completion > 0; continue; }
    const usd = estimateUsd(r, p);
    monthUsd += usd;
    if (d === today) todayUsd += usd;
  }
  return { todayUsd, monthUsd, unpriced };
}
