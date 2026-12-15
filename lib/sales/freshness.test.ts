// How fresh the Sales data is: the latest upload against the expected cadence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_EVERY_DAYS, freshness, parseEvery, parseEveryForm } from "./freshness";

const at = (iso: string) => new Date(iso);

test("days are counted in Jakarta calendar days", () => {
  // 23:30 WIB on 14 Dec, read at 00:30 WIB on 15 Dec: one day, not zero
  const f = freshness(at("2026-12-14T16:30:00Z"), at("2026-12-14T17:30:00Z"), 7)!;
  assert.equal(f.day, "2026-12-14");
  assert.equal(f.ageDays, 1);
  assert.equal(f.behindDays, 0);
  assert.equal(freshness(at("2026-12-15T01:00:00Z"), at("2026-12-15T09:00:00Z"), 7)!.ageDays, 0);
});

test("within the cadence up to and including the last day; after that, days behind", () => {
  const up = at("2026-12-01T03:00:00Z");
  assert.equal(freshness(up, at("2026-12-08T03:00:00Z"), 7)!.behindDays, 0);
  assert.equal(freshness(up, at("2026-12-09T03:00:00Z"), 7)!.behindDays, 1);
  assert.equal(freshness(up, at("2026-12-15T03:00:00Z"), 7)!.behindDays, 7);
  assert.equal(freshness(up, at("2026-12-15T03:00:00Z"), 14)!.behindDays, 0);
});

test("no upload yet: nothing to measure", () => {
  assert.equal(freshness(null, at("2026-12-15T03:00:00Z"), 7), null);
});

test("the cadence: stored days 1–90, else the weekly default; the form takes blank as the default", () => {
  assert.equal(DEFAULT_EVERY_DAYS, 7);
  assert.equal(parseEvery(null), 7);
  assert.equal(parseEvery("3"), 3);
  assert.equal(parseEvery("0"), 7);
  assert.equal(parseEvery("abc"), 7);
  assert.equal(parseEvery("91"), 7);
  assert.deepEqual(parseEveryForm(" 14 "), { ok: true, days: 14 });
  assert.deepEqual(parseEveryForm(""), { ok: true, days: 7 });
  assert.deepEqual(parseEveryForm("0"), { ok: false });
  assert.deepEqual(parseEveryForm("2.5"), { ok: false });
});
