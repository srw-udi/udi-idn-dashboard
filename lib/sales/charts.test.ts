import { test } from "node:test";
import assert from "node:assert/strict";
import { leadsOnKey, weeklyRows } from "./charts";

test("“Leads on” labels sort by month and week, as the sheet wrote them", () => {
  const labels = ["Oct Week 1", "Sep Week 4", "Before Sep", "Sep Week 1", "2026-11-03", "Nov Week 2", "later", "Oct Week 4"];
  assert.deepEqual([...labels].sort((a, b) => leadsOnKey(a) - leadsOnKey(b)),
    ["Before Sep", "Sep Week 1", "Sep Week 4", "Oct Week 1", "Oct Week 4", "2026-11-03", "Nov Week 2", "later"]);
  assert.equal(leadsOnKey("sep  week 2"), leadsOnKey("Sep Week 2"));
});

test("weekly rows: deals per label split into in progress, won and dropped; empty label last", () => {
  const rows = weeklyRows([
    { label: "Sep Week 2", statusId: "meeting", n: 3 }, { label: "Sep Week 2", statusId: "won", n: 1 },
    { label: "Before Sep", statusId: "drop", n: 2 }, { label: "Before Sep", statusId: "prospect", n: 4 },
    { label: "", statusId: "prospect", n: 5 }, { label: "Sep Week 2", statusId: "drop", n: 1 },
  ]);
  assert.deepEqual(rows, [
    { label: "Before Sep", open: 4, won: 0, dropped: 2, total: 6 },
    { label: "Sep Week 2", open: 3, won: 1, dropped: 1, total: 5 },
    { label: "", open: 5, won: 0, dropped: 0, total: 5 },
  ]);
});
