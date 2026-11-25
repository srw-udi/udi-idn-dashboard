// lib/ai/chat.ts — one JSON answer from an OpenAI-compatible chat API, for the
// AI suggestions on the Action AI page (lib/kpi/advice.ts). No SDK.
//
//   AI_BASE_URL + AI_MODEL + AI_API_KEY: Netra (https://api.netra.sh/v1, e.g. a
//   DeepSeek model) or any other OpenAI-compatible provider. AI_FALLBACK_MODEL,
//   when set, is tried after a 429, a 5xx or a timeout of the first model.
//   Any of the three missing: no AI, and the page shows the standard suggestions.
//
// Server-only: the key never reaches the browser. Every model try is reported
// through onAttempt, for the usage log on /admin (lib/ai/usage.ts).
import { parseUsage, type Tokens } from "./usage";
import { readSse } from "./stream";

type Env = Record<string, string | undefined>;
export type AiConfig = { baseUrl: string; models: string[]; key: string };

export function aiConfig(env: Env = process.env): AiConfig | null {
  const base = env.AI_BASE_URL?.trim(), model = env.AI_MODEL?.trim(), key = env.AI_API_KEY?.trim();
  if (!base || !model || !key) return null;
  const fallback = env.AI_FALLBACK_MODEL?.trim();
  return { baseUrl: base.replace(/\/+$/, ""), models: fallback && fallback !== model ? [model, fallback] : [model], key };
}

type ChatReply = { choices?: { message?: { content?: string | null }; finish_reason?: string | null }[] };

/**
 * The JSON a chat completion carries, or null. Null for anything but a
 * finished answer: a reply cut off at the token limit can still parse while
 * missing fields, so it is not trusted at all.
 */
export function parseChatJson(body: unknown): unknown {
  const choice = (body as ChatReply | null)?.choices?.[0];
  if (!choice) return null;
  if (choice.finish_reason && choice.finish_reason !== "stop") return null;
  const text = (choice.message?.content ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Asks for a JSON object; returns it with the model that answered. Some
 * providers refuse `response_format`: on a 400 or 422 the same request goes
 * once more without it (the prompt asks for JSON too). A 429, a 5xx or a
 * timeout moves on to the fallback model. Throws with the last reason, so the
 * caller can record why.
 */
/** One model try, for the usage log (lib/ai/usage-store.ts). Tokens null when the reply had none. */
export type ChatAttempt = { model: string; ok: boolean; status: number | null; error: string | null; tokens: Tokens | null; ms: number; requestId: string | null };

export async function chatJson(
  cfg: AiConfig, system: string, user: string,
  opts: { maxTokens?: number; timeoutMs?: number; onAttempt?: (a: ChatAttempt) => void } = {},
): Promise<{ model: string; json: unknown }> {
  const send = (model: string, strict: boolean) => fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: opts.maxTokens ?? 4096,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      ...(strict ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
  });
  const note = (a: ChatAttempt) => { try { opts.onAttempt?.(a); } catch { /* the log never breaks a call */ } };
  let reason = "no model";
  for (const model of cfg.models) {
    const started = Date.now();
    let res: Response | null = null;
    try {
      res = await send(model, true);
      if (res.status === 400 || res.status === 422) res = await send(model, false);
      const requestId = res.headers.get("x-request-id");
      if (!res.ok) {
        reason = `AI provider answered ${res.status} (${model})`;
        note({ model, ok: false, status: res.status, error: reason, tokens: null, ms: Date.now() - started, requestId });
        if (res.status === 429 || res.status >= 500) continue;
        break;
      }
      const body = await res.json().catch(() => null);
      const json = parseChatJson(body);
      const tokens = parseUsage(body);
      if (json === null) {
        const error = `AI reply was not finished JSON (${model})`;
        note({ model, ok: false, status: res.status, error, tokens, ms: Date.now() - started, requestId });
        throw new Error(error);
      }
      note({ model, ok: true, status: res.status, error: null, tokens, ms: Date.now() - started, requestId });
      return { model, json };
    } catch (e) {
      if (e instanceof Error && e.name === "TimeoutError") {
        reason = `AI provider timed out (${model})`;
        note({ model, ok: false, status: null, error: reason, tokens: null, ms: Date.now() - started, requestId: null });
        continue;
      }
      if (!res) note({ model, ok: false, status: null, error: String(e).slice(0, 200), tokens: null, ms: Date.now() - started, requestId: null });
      throw e;
    }
  }
  throw new Error(reason);
}

/**
 * A streamed answer (the dashboard chat): yields text as it arrives, then
 * returns the model, the finish reason and the usage (asked for with
 * stream_options.include_usage; null when the provider does not send it).
 * Falls back to the next model on 429, 5xx or a timeout before the first
 * byte; once text has started, an error ends the stream. Every try is
 * reported through onAttempt, like chatJson.
 */
export async function* chatStream(
  cfg: AiConfig, messages: { role: "system" | "user" | "assistant"; content: string }[],
  opts: { maxTokens?: number; signal?: AbortSignal; onAttempt?: (a: ChatAttempt) => void } = {},
): AsyncGenerator<string, { model: string; finish: string | null; tokens: Tokens | null }> {
  const note = (a: ChatAttempt) => { try { opts.onAttempt?.(a); } catch { /* the log never breaks a call */ } };
  let reason = "no model";
  for (const model of cfg.models) {
    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}`, Accept: "text/event-stream" },
        body: JSON.stringify({ model, temperature: 0.3, max_tokens: opts.maxTokens ?? 4096, stream: true, stream_options: { include_usage: true }, messages }),
        signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
      });
    } catch (e) {
      reason = e instanceof Error && e.name === "TimeoutError" ? `AI provider timed out (${model})` : String(e).slice(0, 200);
      note({ model, ok: false, status: null, error: reason, tokens: null, ms: Date.now() - started, requestId: null });
      if (opts.signal?.aborted) throw e;
      continue;
    }
    const requestId = res.headers.get("x-request-id");
    if (!res.ok || !res.body) {
      reason = `AI provider answered ${res.status} (${model})`;
      note({ model, ok: false, status: res.status, error: reason, tokens: null, ms: Date.now() - started, requestId });
      if (res.status === 429 || res.status >= 500) continue;
      break;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", finish: string | null = null, tokens: Tokens | null = null, error: string | null = null;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const r = readSse(buf + dec.decode(value, { stream: true }));
        buf = r.rest;
        finish = r.finish ?? finish;
        tokens = r.usage ?? tokens;
        for (const d of r.deltas) yield d;
      }
      const last = readSse(buf + "\n\n");
      finish = last.finish ?? finish;
      tokens = last.usage ?? tokens;
      for (const d of last.deltas) yield d;
    } catch (e) {
      error = String(e).slice(0, 200);
      throw e;
    } finally {
      note({ model, ok: !error && (finish === null || finish === "stop"), status: res.status, error: error ?? (finish && finish !== "stop" ? `stopped: ${finish}` : null), tokens, ms: Date.now() - started, requestId });
    }
    return { model, finish, tokens };
  }
  throw new Error(reason);
}
