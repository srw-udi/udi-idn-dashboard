import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtIdr } from "../format";
import { HQ_RATE, idrOf, shownRate } from "./rupiah";

test("rupiah typed by hand is shown as typed; won is converted at the rate, HQ's until one is set", () => {
  assert.equal(idrOf({ krw: 1_935_500, local: 24_000_000 }, 0.079), 24_000_000);
  assert.equal(idrOf({ krw: 2_212_000, local: null }, null), 28_000_000);
  assert.equal(idrOf({ krw: 2_212_000, local: null }, 0.08), 27_650_000);
  assert.equal(idrOf({ krw: 0, local: null }, null), 0);
  assert.equal(idrOf({ krw: null, local: null }, 0.08), null);
  assert.deepEqual([shownRate(null), shownRate(0.08)], [HQ_RATE, 0.08]);
});

test("rupiah is short, in the reader's language", () => {
  const plain = (s: string) => s.replace(/\s/g, " ");
  assert.equal(plain(fmtIdr(180_000_000, "id")), "Rp 180 jt");
  assert.equal(plain(fmtIdr(1_250_000_000, "id")), "Rp 1,3 M");
  assert.equal(plain(fmtIdr(180_000_000, "en")), "Rp 180M");
  assert.equal(plain(fmtIdr(180_000_000, "ko")), "Rp 1.8억");
});
