"use server";
// Team tasks on the Action AI page: editors and admins take on a next action
// and check it off (lib/access.ts). Viewers see the list only.
import { revalidatePath } from "next/cache";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { normalizeEmail } from "@/lib/access";
import { parseTaskForm } from "@/lib/kpi/tasks";
import { createTask, setTaskDone } from "@/lib/kpi/tasks-store";

const strings = (fd: FormData) =>
  Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function addTask(fd: FormData) {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return;
  const pics = (await listMembers()).map((m) => normalizeEmail(m.email));
  const parsed = parseTaskForm(strings(fd), pics);
  // The form only offers valid values; anything else is a tampered post and is ignored.
  if (parsed.ok) await createTask(parsed.task, user.email);
  revalidatePath("/");
}

export async function markTask(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id) await setTaskDone(id, fd.get("done") === "1", user.email);
  revalidatePath("/");
}
