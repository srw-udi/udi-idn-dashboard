// Session progress, checked against Data Labs "Combine with Launchpad".
import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionSeries } from "./charts";
import { LEGACY } from "./legacy";
import { DATALABS_RUN } from "./datalabs";

test("people reaching each session = Launchpad + Legacy + adjustment (Combine sheet)", () => {
  const s = sessionSeries(DATALABS_RUN.quality, LEGACY);
  assert.deepEqual(s.map((x) => x.total), [7403, 5966, 5855, 4977, 4608, 4441, 4370, 4333, 3809]);
  assert.deepEqual(s.map((x) => x.key), ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "finished"]);
  assert.equal(s[0].kept, null);
  assert.equal(Math.round(s[1].kept! * 1000) / 10, 80.6);    // k1
  assert.equal(s[1].lost, 1437);
});

