// lib/ai/chat.ts — one JSON answer from an OpenAI-compatible chat API, for the
// AI suggestions on the Action AI page (lib/kpi/advice.ts). No SDK.
//
//   AI_BASE_URL + AI_MODEL + AI_API_KEY: Netra (https://api.netra.sh/v1, e.g. a
//   DeepSeek model) or any other OpenAI-compatible provider. AI_FALLBACK_MODEL,
//   when set, is tried after a 429, a 5xx or a timeout of the first model.
//   Any of the three missing: no AI, and the page shows the standard suggestions.
//
// Server-only: the key never reaches the browser.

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
export async function chatJson(cfg: AiConfig, system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number } = {}): Promise<{ model: string; json: unknown }> {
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
  let reason = "no model";
  for (const model of cfg.models) {
    try {
      let res = await send(model, true);
      if (res.status === 400 || res.status === 422) res = await send(model, false);
      if (!res.ok) {
        reason = `AI provider answered ${res.status} (${model})`;
        if (res.status === 429 || res.status >= 500) continue;
        break;
      }
      const json = parseChatJson(await res.json().catch(() => null));
      if (json === null) throw new Error(`AI reply was not finished JSON (${model})`);
      return { model, json };
    } catch (e) {
      if (e instanceof Error && e.name === "TimeoutError") { reason = `AI provider timed out (${model})`; continue; }
      throw e;
    }
  }
  throw new Error(reason);
}
