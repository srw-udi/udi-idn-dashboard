// Session progress, checked against the Data Labs Legacy Share file of 19 Nov.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionSeries } from "./charts";
import { LEGACY } from "./legacy";
import { DATALABS_RUN } from "./datalabs";

test("people reaching each session = Launchpad + Legacy = Data Labs totals of 19 Nov", () => {
  const s = sessionSeries(DATALABS_RUN.quality, LEGACY);
  assert.deepEqual(s.map((x) => x.total), [7514, 6027, 5910, 5070, 4689, 4509, 4428, 4388, 3853]);
  assert.deepEqual(s.map((x) => x.key), ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "finished"]);
  assert.equal(s[0].kept, null);
  assert.equal(Math.round(s[1].kept! * 1000) / 10, 80.2);    // k1
  assert.equal(s[1].lost, 1487);
});

