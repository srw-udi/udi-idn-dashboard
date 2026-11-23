import { test } from "node:test";
import assert from "node:assert/strict";
import { DATALABS_RUN } from "./datalabs";
import { alertTotals, combine } from "./combine";
import { LEGACY } from "./legacy";

test("Data Labs file mode reproduces the Data Labs totals of 19 Nov 10:00 KST", () => {
  const q = DATALABS_RUN.quality;
  const c = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  assert.deepEqual(
    [c.signups.total, c.starters.total, c.reachedS2.total, c.finishers.total, c.completers.total, c.validCompleters.total, c.paired.total],
    [11056, 7514, 6027, 3853, 3494, 1292, 4158],
  );
  assert.deepEqual(alertTotals(DATALABS_RUN.snapshot, LEGACY.alert.certificateOverlap),
    { participants: 11056, graduates: 3853, certificates: 3496 });
  assert.equal(DATALABS_RUN.snapshot.t, "2026-11-19 01:00:12");
  assert.equal(DATALABS_RUN.source, "datalabs");
});
