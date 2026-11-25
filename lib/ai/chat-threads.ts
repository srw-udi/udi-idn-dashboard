// lib/ai/chat-threads.ts — the chat history in chat_threads: each person sees
// only their own, and only their newest 5 are kept (lib/ai/chat-rules.ts).
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { MAX_THREADS, threadTitle, threadsToDrop } from "./chat-rules";

export type StoredMsg = { role: "user" | "assistant"; content: string; costIdr?: number | null };

export async function listThreads(user: string) {
  const rows = await prisma.chatThread.findMany({ where: { user }, orderBy: { updatedAt: "desc" }, take: MAX_THREADS, select: { id: true, title: true, updatedAt: true } });
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt.toISOString() }));
}

export async function getThread(user: string, id: string): Promise<StoredMsg[] | null> {
  const t = await prisma.chatThread.findFirst({ where: { id, user }, select: { messages: true } });
  return t ? (t.messages as unknown as StoredMsg[]) : null;
}

/** Creates or updates a chat (only the person's own), then drops their chats beyond the newest 5. */
export async function saveThread(user: string, id: string | null, messages: StoredMsg[]): Promise<string> {
  const json = messages.slice(-40) as unknown as Prisma.InputJsonValue;
  const title = threadTitle(messages.find((m) => m.role === "user")?.content ?? "Chat");
  let tid: string | null = null;
  if (id) tid = (await prisma.chatThread.updateMany({ where: { id, user }, data: { messages: json } })).count === 1 ? id : null;
  if (!tid) tid = (await prisma.chatThread.create({ data: { user, title, messages: json }, select: { id: true } })).id;
  const all = await prisma.chatThread.findMany({ where: { user }, select: { id: true, updatedAt: true } });
  const drop = threadsToDrop(all);
  if (drop.length) await prisma.chatThread.deleteMany({ where: { user, id: { in: drop } } });
  return tid;
}

export async function deleteThread(user: string, id: string) {
  await prisma.chatThread.deleteMany({ where: { id, user } });
}
