// /api/chat — the dashboard chat (components/AiChat.tsx). Members (editors and
// admins) always; guests (signed-in viewers) unless an admin turned them off in
// /admin (lib/ai/chat-rules.ts chatAllowed). Not in an open preview: a chat
// needs an e-mail to keep its history and limit under.
//   GET            → { on, spend, cap, threads, keep }: the person's spend, daily limit and history (newest 5 for members, 3 for guests by default).
//   GET ?thread=id → that chat's messages (own chats only).
//   POST           → streams the answer as NDJSON: {"d": text} pieces, then
//                    {"done": …} with the cost, spend, limit and the saved chat id;
//                    {"error": code} on a failure, "cap" when today's limit is reached.
//   DELETE ?thread=id → removes one of the person's chats.
// The model is told who is asking (a name from the e-mail) and which tasks and
// deals are theirs (lib/ai/chat-data.ts), without any e-mail in the data.
import { currentUser, hasDashboardDb } from "@/lib/session";
import { aiConfig, chatStream } from "@/lib/ai/chat";
import { chatSystemPrompt, cleanHistory } from "@/lib/ai/chat-context";
import { chatData } from "@/lib/ai/chat-data";
import { capCheck, capFor, chatAllowed, keepFor, salesScope, tracksFor, nameFromEmail, type Caps } from "@/lib/ai/chat-rules";
import { deleteThread, getThread, listThreads, saveThread, type StoredMsg } from "@/lib/ai/chat-threads";
import { usageRecorder, userUsageThisMonth } from "@/lib/ai/usage-store";
import { estimateUsd, priceFor, userSpend } from "@/lib/ai/usage";
import { aiPrices, chatCaps, hiddenTabs, salesTabs } from "@/lib/settings";
import { isLang } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The signed-in person with the chat settings, when they may use the chat. */
async function asker() {
  const user = await currentUser();
  if (!user) return null;
  const caps = await chatCaps();
  return chatAllowed(caps, user.role) ? { ...user, caps, keep: keepFor(caps, user.role), guest: user.role === "viewer" } : null;
}

/** Spend today and this month in rupiah, and the person's daily limit. */
async function standing(user: { email: string; role: string; caps: Caps }) {
  const caps = user.caps;
  const [{ prices, rate }, rows] = await Promise.all([aiPrices(), userUsageThisMonth(user.email).catch(() => [])]);
  const s = userSpend(prices, rows, user.email, new Date());
  const idr = (usd: number) => (rate ? Math.round(usd * rate) : null);
  const capIdr = capFor(caps, user.email, user.role);
  const todayIdr = idr(s.todayUsd);
  return {
    spend: { todayIdr, monthIdr: idr(s.monthUsd), unpriced: s.unpriced, rateSet: rate !== null },
    cap: { idr: capIdr, admin: user.role === "admin", ...capCheck(capIdr, todayIdr ?? 0, rate !== null) },
  };
}

const threadsOf = (user: { email: string; keep: number }) => (hasDashboardDb() ? listThreads(user.email, user.keep).catch(() => []) : Promise.resolve([]));

/** A guest's chat gets only the Sales pipelines a guest can open (lib/ai/chat-rules.ts salesScope). */
async function scopeOf(guest: boolean) {
  if (!guest) return { pipelines: null, tracks: null };
  const [hidden, { tabs }] = await Promise.all([hiddenTabs(), salesTabs()]);
  return { pipelines: salesScope(hidden, tabs, true), tracks: tracksFor(hidden, true) };
}

export async function GET(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("thread");
  if (id) {
    const messages = hasDashboardDb() ? await getThread(user.email, id).catch(() => null) : null;
    return messages ? Response.json({ id, messages }) : Response.json({ error: "not_found" }, { status: 404 });
  }
  const [st, threads] = await Promise.all([standing(user), threadsOf(user)]);
  return Response.json({ on: aiConfig() !== null, ...st, threads, keep: user.keep });
}

export async function DELETE(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ error: "forbidden" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("thread");
  if (id && hasDashboardDb()) await deleteThread(user.email, id);
  return Response.json({ threads: await threadsOf(user), keep: user.keep });
}

export async function POST(req: Request) {
  const user = await asker();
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
        const system = chatSystemPrompt(lang, JSON.stringify(await chatData(user.email, await scopeOf(user.guest))), { name: nameFromEmail(user.email), role: user.role });
        const it = chatStream(cfg, [{ role: "system", content: system }, ...history], { maxTokens: 4096, signal: req.signal, onAttempt: usage.onAttempt });
        let r = await it.next();
        while (!r.done) { answer += r.value; ctl.enqueue(line({ d: r.value })); r = await it.next(); }
        await usage.flush();
        const { prices, rate } = await aiPrices();
        const p = priceFor(prices, r.value.model);
        const usd = p && r.value.tokens ? estimateUsd(r.value.tokens, p) : null;
        const costIdr = usd !== null && rate ? Math.round(usd * rate) : null;
        const saved: StoredMsg[] = [...history, { role: "assistant", content: answer, costIdr }];
        const id = hasDashboardDb() ? await saveThread(user.email, threadId, saved, user.keep).catch((e) => { console.error("chat: not saved", e); return null; }) : null;
        const [after, threads] = await Promise.all([standing(user), threadsOf(user)]);
        ctl.enqueue(line({ done: true, finish: r.value.finish, costIdr, costUsd: usd, tokens: r.value.tokens, threadId: id, threads, keep: user.keep, ...after }));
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
