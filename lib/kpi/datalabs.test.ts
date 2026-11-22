import { test } from "node:test";
import assert from "node:assert/strict";
import { DATALABS_RUN } from "./datalabs";
import { alertTotals, combine } from "./combine";
import { LEGACY } from "./legacy";

test("Data Labs file mode reproduces the dashboard values of 8 Nov 17:00 KST", () => {
  const q = DATALABS_RUN.quality;
  const c = combine({ ...q.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
  assert.deepEqual(
    [c.signups.total, c.starters.total, c.reachedS2.total, c.finishers.total, c.completers.total, c.validCompleters.total, c.paired.total],
    [10732, 7403, 5966, 3809, 3446, 1292, 4106],
  );
  assert.deepEqual(alertTotals(DATALABS_RUN.snapshot, LEGACY.alert.certificateOverlap),
    { participants: 10732, graduates: 3809, certificates: 3447 });
  assert.equal(DATALABS_RUN.snapshot.t, "2026-11-08 08:00:54");
  assert.equal(DATALABS_RUN.source, "datalabs");
});
