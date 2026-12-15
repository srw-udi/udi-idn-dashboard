// lib/ai/chat-threads.ts — the chat history in chat_threads: each person sees
// only their own, and only their newest `keep` are kept (5 for members, 3 for
// guests unless an admin sets other numbers; lib/ai/chat-rules.ts keepFor).
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { threadTitle, threadsToDrop } from "./chat-rules";

export type StoredMsg = { role: "user" | "assistant"; content: string; costIdr?: number | null };

export async function listThreads(user: string, keep: number) {
  const rows = await prisma.chatThread.findMany({ where: { user }, orderBy: { updatedAt: "desc" }, take: keep, select: { id: true, title: true, updatedAt: true } });
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updatedAt.toISOString() }));
}

export async function getThread(user: string, id: string): Promise<StoredMsg[] | null> {
  const t = await prisma.chatThread.findFirst({ where: { id, user }, select: { messages: true } });
  return t ? (t.messages as unknown as StoredMsg[]) : null;
}

/** Creates or updates a chat (only the person's own), then drops their chats beyond the newest `keep`. */
export async function saveThread(user: string, id: string | null, messages: StoredMsg[], keep: number): Promise<string> {
  const json = messages.slice(-40) as unknown as Prisma.InputJsonValue;
  const title = threadTitle(messages.find((m) => m.role === "user")?.content ?? "Chat");
  let tid: string | null = null;
  if (id) tid = (await prisma.chatThread.updateMany({ where: { id, user }, data: { messages: json } })).count === 1 ? id : null;
  if (!tid) tid = (await prisma.chatThread.create({ data: { user, title, messages: json }, select: { id: true } })).id;
  const all = await prisma.chatThread.findMany({ where: { user }, select: { id: true, updatedAt: true } });
  const drop = threadsToDrop(all, keep);
  if (drop.length) await prisma.chatThread.deleteMany({ where: { user, id: { in: drop } } });
  return tid;
}

export async function deleteThread(user: string, id: string) {
  await prisma.chatThread.deleteMany({ where: { id, user } });
}
