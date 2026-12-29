import { test } from "node:test";
import assert from "node:assert/strict";
import { closing, isActive, leadTypeOf, oneOf, tempOf, PILLARS } from "./lead";

test("active = contact, meeting or proposal", () => {
  assert.deepEqual(["prospect", "contacted", "meeting", "proposal", "won", "lose", "drop", "nurture"].filter(isActive), ["contacted", "meeting", "proposal"]);
});
test("hot needs 40% and a meeting or proposal; no win rate is no tag", () => {
  assert.equal(tempOf({ statusId: "meeting", winRate: 40 }), "hot");
  assert.equal(tempOf({ statusId: "contacted", winRate: 80 }), "warm");   // promising, but no meeting yet
  assert.equal(tempOf({ statusId: "proposal", winRate: 39 }), "warm");
  assert.equal(tempOf({ statusId: "proposal", winRate: 19 }), "cool");
  assert.equal(tempOf({ statusId: "proposal", winRate: null }), null);
  assert.equal(tempOf({ statusId: "won", winRate: 100 }), null);
});
test("lead type falls back to the pipeline", () => {
  assert.equal(leadTypeOf({ leadType: "", pipeline: "partners" }), "partnership");
  assert.equal(leadTypeOf({ leadType: "", pipeline: "rfps" }), "sales");
  assert.equal(leadTypeOf({ leadType: "sales", pipeline: "partners" }), "sales");
});
test("options: empty is fine, an unknown value is not", () => {
  assert.equal(oneOf(PILLARS, ""), true);
  assert.equal(oneOf(PILLARS, "learn"), true);
  assert.equal(oneOf(PILLARS, "x"), false);
});
test("closing a lead: won is 100%, an end date is set once, a drop reason only stays on a drop", () => {
  assert.deepEqual(closing("won", { winRate: 70, endOn: null, dropReason: "" }, "2026-12-28"), { winRate: 100, endOn: "2026-12-28", dropReason: "" });
  assert.deepEqual(closing("drop", { winRate: 30, endOn: "2026-12-01", dropReason: "budget" }, "2026-12-28"), { winRate: 30, endOn: "2026-12-01", dropReason: "budget" });
  assert.deepEqual(closing("meeting", { winRate: 30, endOn: null, dropReason: "budget" }, "2026-12-28"), { winRate: 30, endOn: null, dropReason: "" });
});
test("reopening a closed lead takes back what closing set", () => {
  assert.deepEqual(closing("proposal", { winRate: 100, endOn: "2026-12-20", dropReason: "" }, "2026-12-28", "won"), { winRate: null, endOn: null, dropReason: "" });
  assert.deepEqual(closing("meeting", { winRate: 30, endOn: "2026-12-20", dropReason: "budget" }, "2026-12-28", "drop"), { winRate: 30, endOn: null, dropReason: "" });
});
