import { test } from "node:test";
import assert from "node:assert/strict";
import { utcToKst } from "./format";

test("UTC literal to KST label, across midnight", () => {
  assert.equal(utcToKst("2026-11-08 08:00:54"), "2026-11-08 17:00");
  assert.equal(utcToKst("2026-11-10 16:30:00"), "2026-11-11 01:30");
});
