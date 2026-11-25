// lib/kpi/tasks.ts — team tasks on the Action AI page. An editor or admin
// takes on a next action (usually its AI suggestion), picks a PIC, and checks
// it off when done. Pure; the database side is lib/kpi/tasks-store.ts.
import type { Owner } from "./actions";

/** all time, the internship campaign, or one campaign link ("link:SQD-CHLG"). */
export type Scope = "all" | "camp" | `link:${string}`;
export const isScope = (v: string): v is Scope => v === "all" || v === "camp" || /^link:[A-Za-z0-9_-]{1,40}$/.test(v);
const ISSUES = ["start", "s1", "mid", "out"] as const;
export type TaskIssue = (typeof ISSUES)[number];

export type NewTask = {
  title: string; detail: string; pic: string;
  scope: Scope | null; issueId: TaskIssue | null;   // the next action it came from
  adviceT: string | null;                           // the Slack post whose AI suggestion it copied
};
export type TaskView = NewTask & {
  id: string; status: "open" | "done";
  createdBy: string; createdAt: Date; doneBy: string | null; doneAt: Date | null;
};
export type TaskField = "title" | "pic";

const CAP = { title: 200, detail: 2000 } as const;

export const ownerEmail = (owner: Owner) => `${owner}@udimpact.ai`;

const str = (v: string | undefined) => (v ?? "").trim();

/** The "Make it a task" form. `pics` = the editors and admins, lower-cased. */
export function parseTaskForm(v: Record<string, string | undefined>, pics: string[]): { ok: true; task: NewTask } | { ok: false; errors: TaskField[] } {
  const title = str(v.title).slice(0, CAP.title);
  const pic = str(v.pic).toLowerCase();
  const errors: TaskField[] = [];
  if (!title) errors.push("title");
  if (!pics.includes(pic)) errors.push("pic");
  if (errors.length) return { ok: false, errors };
  const scope = isScope(str(v.scope)) ? (str(v.scope) as Scope) : null;
  const issueId = (ISSUES as readonly string[]).includes(str(v.issueId)) ? (str(v.issueId) as TaskIssue) : null;
  return {
    ok: true,
    task: { title, detail: str(v.detail).slice(0, CAP.detail), pic, scope, issueId, adviceT: str(v.adviceT) || null },
  };
}

/** The open task made from this next action, if any. */
export function openTaskFor(tasks: TaskView[], scope: Scope, issueId: string): TaskView | null {
  return tasks.find((t) => t.status === "open" && t.scope === scope && t.issueId === issueId) ?? null;
}

/** Open first, oldest first (longest waiting on top); then done, latest first. */
export function sortTasks(tasks: TaskView[]): TaskView[] {
  const open = tasks.filter((t) => t.status === "open").sort((a, b) => +a.createdAt - +b.createdAt);
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => +(b.doneAt ?? 0) - +(a.doneAt ?? 0));
  return [...open, ...done];
}
