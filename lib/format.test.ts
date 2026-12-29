import { test } from "node:test";
import assert from "node:assert/strict";
import { hourCutoff, utcToKst, fmtWon } from "./format";

test("UTC literal to KST label, across midnight", () => {
  assert.equal(utcToKst("2026-11-08 08:00:54"), "2026-11-08 17:00");
  assert.equal(utcToKst("2026-11-10 16:30:00"), "2026-11-11 01:30");
});

test("hourly cutoff: the start of the current UTC hour, as a UTC literal", () => {
  assert.equal(hourCutoff(new Date("2026-11-11T05:42:13.456Z")), "2026-11-11 05:00:00");
  assert.equal(hourCutoff(new Date("2026-11-11T23:00:00.000Z")), "2026-11-11 23:00:00");
});

test("won in millions with one decimal; small amounts in thousands", () => {
  assert.deepEqual([22_900_000, 1_250_000_000, 51_000, 8_000, 0].map(fmtWon), ["₩22.9M", "₩1,250.0M", "₩0.1M", "₩8K", "₩0"]);
});
