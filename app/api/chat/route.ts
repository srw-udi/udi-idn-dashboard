// /api/chat — the dashboard chat (components/AiChat.tsx). Members only
// (editors and admins, lib/access.ts). POST streams the answer as NDJSON:
// {"d": text} pieces, then {"done": …} with this answer's estimated cost and
// the person's spend today and this month in rupiah; {"error": code} on a
// failure. GET returns the person's spend for the panel's footer.
import { currentUser } from "@/lib/session";
import { can } from "@/lib/access";
import { aiConfig, chatStream } from "@/lib/ai/chat";
import { chatSystemPrompt, cleanHistory } from "@/lib/ai/chat-context";
import { chatData } from "@/lib/ai/chat-data";
import { usageRecorder, userUsageThisMonth } from "@/lib/ai/usage-store";
import { estimateUsd, priceFor, userSpend } from "@/lib/ai/usage";
import { aiPrices } from "@/lib/settings";
import { isLang } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function member() {
  const user = await currentUser();
  return user && can(user.role, "edit") ? user : null;
}

async function spend(email: string) {
  const [{ prices, rate }, rows] = await Promise.all([aiPrices(), userUsageThisMonth(email).catch(() => [])]);
  const s = userSpend(prices, rows, email, new Date());
  const idr = (usd: number) => (rate ? Math.round(usd * rate) : null);
  return { todayIdr: idr(s.todayUsd), monthIdr: idr(s.monthUsd), unpriced: s.unpriced, rateSet: rate !== null };
}

export async function GET() {
  const user = await member();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  return Response.json({ on: aiConfig() !== null, spend: await spend(user.email) });
}

export async function POST(req: Request) {
  const user = await member();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const cfg = aiConfig();
  if (!cfg) return Response.json({ error: "off" }, { status: 503 });
  const body = await req.json().catch(() => null) as { messages?: unknown; lang?: unknown } | null;
  const history = cleanHistory(body?.messages);
  if (!history) return Response.json({ error: "empty" }, { status: 400 });
  const lang = isLang(body?.lang) ? body.lang : "en";

  const enc = new TextEncoder();
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + "\n");
  const usage = usageRecorder("chat", user.email);

  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      try {
        const system = chatSystemPrompt(lang, JSON.stringify(await chatData()));
        const it = chatStream(cfg, [{ role: "system", content: system }, ...history], { maxTokens: 4096, signal: req.signal, onAttempt: usage.onAttempt });
        let r = await it.next();
        while (!r.done) { ctl.enqueue(line({ d: r.value })); r = await it.next(); }
        await usage.flush();
        const { prices, rate } = await aiPrices();
        const p = priceFor(prices, r.value.model);
        const usd = p && r.value.tokens ? estimateUsd(r.value.tokens, p) : null;
        ctl.enqueue(line({ done: true, finish: r.value.finish, costIdr: usd !== null && rate ? Math.round(usd * rate) : null, costUsd: usd, tokens: r.value.tokens, spend: await spend(user.email) }));
      } catch (e) {
        console.error("chat: failed", e);
        await usage.flush();
        if (!req.signal.aborted) ctl.enqueue(line({ error: "failed" }));
      } finally {
        ctl.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
