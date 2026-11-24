// lib/kpi/tasks-store.ts — team tasks in the dashboard database (action_tasks).
// The rules are in lib/kpi/tasks.ts; this file only reads and writes.
import { prisma } from "@/lib/db";
import { sortTasks, type NewTask, type Scope, type TaskIssue, type TaskView } from "./tasks";

/** Tasks marked done longer ago than this leave the list (they stay in the table). */
const DONE_DAYS = 30;

export async function listTasks(now = new Date()): Promise<TaskView[]> {
  const since = new Date(now.getTime() - DONE_DAYS * 864e5);
  const rows = await prisma.actionTask.findMany({ where: { OR: [{ status: "open" }, { doneAt: { gte: since } }] }, take: 200 });
  return sortTasks(rows.map((r) => ({
    ...r, scope: r.scope as Scope | null, issueId: r.issueId as TaskIssue | null, status: r.status === "done" ? "done" : "open",
  })));
}

export async function createTask(task: NewTask, by: string) {
  await prisma.actionTask.create({ data: { ...task, createdBy: by } });
}

export async function setTaskDone(id: string, done: boolean, by: string) {
  await prisma.actionTask.updateMany({
    where: { id },
    data: done ? { status: "done", doneBy: by, doneAt: new Date() } : { status: "open", doneBy: null, doneAt: null },
  });
}
