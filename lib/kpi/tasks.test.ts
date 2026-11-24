// A suggestion an editor takes on becomes a team task with a PIC, then done.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerEmail, parseTaskForm, openTaskFor, sortTasks, type TaskView } from "./tasks";

const pics = ["dinda@udimpact.ai", "kusuma@udimpact.ai", "sandy@udimpact.ai"];

test("the PIC of a suggestion defaults to its owner's account", () => {
  assert.equal(ownerEmail("dinda"), "dinda@udimpact.ai");
});

test("a task from a suggestion keeps where it came from", () => {
  const r = parseTaskForm({ title: "  Get sign-ups to their first lesson ", detail: "Send the message", pic: "Dinda@udimpact.ai", scope: "all", issueId: "start", adviceT: "2026-11-25 01:00:00" }, pics);
  assert.deepEqual(r, { ok: true, task: { title: "Get sign-ups to their first lesson", detail: "Send the message", pic: "dinda@udimpact.ai", scope: "all", issueId: "start", adviceT: "2026-11-25 01:00:00" } });
});

test("a title is required, the PIC must be an editor or admin, and the source must be real", () => {
  assert.deepEqual(parseTaskForm({ title: " ", pic: "dinda@udimpact.ai" }, pics), { ok: false, errors: ["title"] });
  assert.deepEqual(parseTaskForm({ title: "x", pic: "someone@udimpact.ai" }, pics), { ok: false, errors: ["pic"] });
  const r = parseTaskForm({ title: "x", pic: "sandy@udimpact.ai", scope: "elsewhere", issueId: "cert" }, pics);
  assert.deepEqual(r.ok && [r.task.scope, r.task.issueId], [null, null]);
});

test("long text is cut, not refused", () => {
  const r = parseTaskForm({ title: "t".repeat(300), detail: "d".repeat(3000), pic: "sandy@udimpact.ai" }, pics);
  assert.ok(r.ok);
  assert.equal(r.task.title.length, 200);
  assert.equal(r.task.detail.length, 2000);
});

const task = (id: string, o: Partial<TaskView>): TaskView => ({
  id, title: id, detail: "", pic: "sandy@udimpact.ai", scope: null, issueId: null, adviceT: null,
  status: "open", createdBy: "sandy@udimpact.ai", createdAt: new Date("2026-11-20T00:00:00Z"), doneBy: null, doneAt: null, ...o,
});

test("a suggestion already taken on shows its open task instead of the button", () => {
  const tasks = [task("a", { scope: "all", issueId: "start", status: "done" }), task("b", { scope: "all", issueId: "start" }), task("c", { scope: "camp", issueId: "s1" })];
  assert.equal(openTaskFor(tasks, "all", "start")?.id, "b");
  assert.equal(openTaskFor(tasks, "all", "s1"), null);
});

test("open tasks first (oldest first), then done ones (latest first)", () => {
  const tasks = [
    task("d1", { status: "done", doneAt: new Date("2026-11-21T00:00:00Z") }),
    task("o2", { createdAt: new Date("2026-11-22T00:00:00Z") }),
    task("d2", { status: "done", doneAt: new Date("2026-11-23T00:00:00Z") }),
    task("o1", { createdAt: new Date("2026-11-19T00:00:00Z") }),
  ];
  assert.deepEqual(sortTasks(tasks).map((t) => t.id), ["o1", "o2", "d2", "d1"]);
});

test("a task can come from a campaign link's next action (scope link:CODE)", () => {
  const ok = parseTaskForm({ title: "x", pic: "sandy@udimpact.ai", scope: "link:SQD-CHLG", issueId: "s1" }, pics);
  assert.deepEqual(ok.ok && [ok.task.scope, ok.task.issueId], ["link:SQD-CHLG", "s1"]);
  for (const bad of ["link:", "link:has space", "link:" + "A".repeat(41), "linked:SQD"]) {
    const r = parseTaskForm({ title: "x", pic: "sandy@udimpact.ai", scope: bad }, pics);
    assert.equal(r.ok && r.task.scope, null, bad);
  }
});
