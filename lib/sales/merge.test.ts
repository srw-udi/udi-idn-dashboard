import { test } from "node:test";
import assert from "node:assert/strict";
import { matchPool, mergeRow } from "./merge";

const cur = { statusId: "proposal", picName: "Dinda", nextSteps: "Send price", winRate: 60 };

test("a value the sheet did not change since the last upload keeps what was edited here", () => {
  const r = mergeRow(cur, { statusId: "meeting", picName: "Dinda" }, { statusId: "meeting", picName: "Dinda" }, []);
  assert.deepEqual(r, {});
});
test("a value changed in the sheet since the last upload wins", () => {
  assert.deepEqual(mergeRow(cur, { statusId: "won" }, { statusId: "meeting" }, ["statusId"]), { statusId: "won" });
});
test("an empty cell never erases anything", () => {
  assert.deepEqual(mergeRow(cur, { picName: "", winRate: null }, { picName: "Dinda", winRate: 60 }, []), {});
});
test("first upload after this change (no base): edited fields stay, cleared ones too; the rest follows the sheet", () => {
  assert.deepEqual(mergeRow({ ...cur, picName: "" }, { statusId: "meeting", picName: "Sandy", nextSteps: "Call" }, null, ["statusId", "picName"]),
    { nextSteps: "Call" });
});
test("a value cleared here does not come back while the sheet still says the same", () => {
  assert.deepEqual(mergeRow({ followUpOn: null }, { followUpOn: "2026-12-30" }, { followUpOn: "2026-12-30" }, []), {});
});
test("lists compare by content", () => {
  assert.deepEqual(mergeRow({ links: [{ url: "a" }] }, { links: [{ url: "a" }] }, null, []), {});
  assert.deepEqual(mergeRow({ links: [{ url: "a" }] }, { links: [] }, null, []), {});
});

const pool = [
  { id: "1", org: "Bank A", pipeline: "clients" }, { id: "2", org: "Bank  a", pipeline: "clients" },
  { id: "3", org: "Uni B", pipeline: "partners" }, { id: "4", org: "Only here", pipeline: "clients" },
];
test("rows match by company in the same pipeline first, one lead each; the rest is new or not in the file", () => {
  const rows = [{ org: "bank a", pipeline: "clients" }, { org: "Bank A", pipeline: "clients" }, { org: "Bank A", pipeline: "clients" }, { org: "Uni B", pipeline: "clients" }];
  const m = matchPool(rows, pool);
  assert.deepEqual(m.matched.map((x) => x.id), ["1", "2", "3"]);   // Uni B was moved to partners here: still the same lead
  assert.equal(m.added.length, 1);
  assert.deepEqual(m.absent, ["4"]);
});
test("a lead another row matches exactly is not taken by a row from another pipeline", () => {
  const m = matchPool([{ org: "Uni B", pipeline: "clients" }, { org: "Uni B", pipeline: "partners" }], pool);
  assert.deepEqual(m.matched.map((x) => [x.row.pipeline, x.id]), [["partners", "3"]]);
  assert.equal(m.added.length, 1);
});
