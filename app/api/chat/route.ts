// /api/chat — the dashboard chat (components/AiChat.tsx). Members only
// (editors and admins, lib/access.ts).
//   GET            → { on, spend, cap, threads }: the person's spend, daily limit and history (newest 5).
//   GET ?thread=id → that chat's messages (own chats only).
//   POST           → streams the answer as NDJSON: {"d": text} pieces, then
//                    {"done": …} with the cost, spend, limit and the saved chat id;
//                    {"error": code} on a failure, "cap" when today's limit is reached.
//   DELETE ?thread=id → removes one of the person's chats.
// The model is told who is asking (a name from the e-mail) and which tasks and
// deals are theirs (lib/ai/chat-data.ts), without any e-mail in the data.
import { currentUser, hasDashboardDb } from "@/lib/session";
import { can } from "@/lib/access";
import { aiConfig, chatStream } from "@/lib/ai/chat";
import { chatSystemPrompt, cleanHistory } from "@/lib/ai/chat-context";
import { chatData } from "@/lib/ai/chat-data";
import { capCheck, capFor, nameFromEmail } from "@/lib/ai/chat-rules";
import { deleteThread, getThread, listThreads, saveThread, type StoredMsg } from "@/lib/ai/chat-threads";
import { usageRecorder, userUsageThisMonth } from "@/lib/ai/usage-store";
import { estimateUsd, priceFor, userSpend } from "@/lib/ai/usage";
import { aiPrices, chatCaps } from "@/lib/settings";
import { isLang } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function member() {
  const user = await currentUser();
  return user && can(user.role, "edit") ? user : null;
}

/** Spend today and this month in rupiah, and the person's daily limit. */
async function standing(user: { email: string; role: string }) {
  const [{ prices, rate }, rows, caps] = await Promise.all([aiPrices(), userUsageThisMonth(user.email).catch(() => []), chatCaps()]);
  const s = userSpend(prices, rows, user.email, new Date());
  const idr = (usd: number) => (rate ? Math.round(usd * rate) : null);
  const capIdr = capFor(caps, user.email, user.role);
  const todayIdr = idr(s.todayUsd);
  return {
    spend: { todayIdr, monthIdr: idr(s.monthUsd), unpriced: s.unpriced, rateSet: rate !== null },
    cap: { idr: capIdr, admin: user.role === "admin", ...capCheck(capIdr, todayIdr ?? 0, rate !== null) },
  };
}

const threadsOf = (email: string) => (hasDashboardDb() ? listThreads(email).catch(() => []) : Promise.resolve([]));

export async function GET(req: Request) {
  const user = await member();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("thread");
  if (id) {
    const messages = hasDashboardDb() ? await getThread(user.email, id).catch(() => null) : null;
    return messages ? Response.json({ id, messages }) : Response.json({ error: "not_found" }, { status: 404 });
  }
  const [st, threads] = await Promise.all([standing(user), threadsOf(user.email)]);
  return Response.json({ on: aiConfig() !== null, ...st, threads });
}

export async function DELETE(req: Request) {
  const user = await member();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("thread");
  if (id && hasDashboardDb()) await deleteThread(user.email, id);
  return Response.json({ threads: await threadsOf(user.email) });
}

export async function POST(req: Request) {
  const user = await member();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const cfg = aiConfig();
  if (!cfg) return Response.json({ error: "off" }, { status: 503 });
  const body = await req.json().catch(() => null) as { messages?: unknown; lang?: unknown; threadId?: unknown } | null;
  const history = cleanHistory(body?.messages);
  if (!history) return Response.json({ error: "empty" }, { status: 400 });
  const lang = isLang(body?.lang) ? body.lang : "en";
  const threadId = typeof body?.threadId === "string" ? body.threadId : null;

  const before = await standing(user);
  if (!before.cap.allowed) return Response.json({ error: "cap", ...before }, { status: 429 });

  const enc = new TextEncoder();
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + "\n");
  const usage = usageRecorder("chat", user.email);

  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      let answer = "";
      try {
        const system = chatSystemPrompt(lang, JSON.stringify(await chatData(user.email)), { name: nameFromEmail(user.email), role: user.role });
        const it = chatStream(cfg, [{ role: "system", content: system }, ...history], { maxTokens: 4096, signal: req.signal, onAttempt: usage.onAttempt });
        let r = await it.next();
        while (!r.done) { answer += r.value; ctl.enqueue(line({ d: r.value })); r = await it.next(); }
        await usage.flush();
        const { prices, rate } = await aiPrices();
        const p = priceFor(prices, r.value.model);
        const usd = p && r.value.tokens ? estimateUsd(r.value.tokens, p) : null;
        const costIdr = usd !== null && rate ? Math.round(usd * rate) : null;
        const saved: StoredMsg[] = [...history, { role: "assistant", content: answer, costIdr }];
        const id = hasDashboardDb() ? await saveThread(user.email, threadId, saved).catch((e) => { console.error("chat: not saved", e); return null; }) : null;
        const [after, threads] = await Promise.all([standing(user), threadsOf(user.email)]);
        ctl.enqueue(line({ done: true, finish: r.value.finish, costIdr, costUsd: usd, tokens: r.value.tokens, threadId: id, threads, ...after }));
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
