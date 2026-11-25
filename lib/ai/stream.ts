// lib/ai/stream.ts — reads an OpenAI-compatible streamed reply (server-sent
// events): text deltas, the finish reason, and the usage the last event carries
// when stream_options.include_usage is asked for. Pure.
import { parseUsage, type Tokens } from "./usage";

/** The complete events in `buf`; `rest` is a cut event to prepend to the next chunk. */
export function readSse(buf: string): { deltas: string[]; finish: string | null; usage: Tokens | null; rest: string } {
  const parts = buf.split(/\r?\n\r?\n/);
  const rest = parts.pop() ?? "";
  const deltas: string[] = [];
  let finish: string | null = null, usage: Tokens | null = null;
  for (const part of parts) {
    for (const line of part.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let ev: { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; usage?: unknown };
      try { ev = JSON.parse(data); } catch { continue; }
      const c = ev.choices?.[0];
      if (c?.delta?.content) deltas.push(c.delta.content);
      if (c?.finish_reason) finish = c.finish_reason;
      if (ev.usage) usage = parseUsage(ev) ?? usage;
    }
  }
  return { deltas, finish, usage, rest };
}
