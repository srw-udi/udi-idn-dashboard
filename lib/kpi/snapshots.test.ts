import { test } from "node:test";
import assert from "node:assert/strict";
import { dayWord, isOfficialSlot, liveIsNewer, pickOfficial } from "./snapshots";

test("official slots: the 10:00 and 17:00 KST posts (01 and 08 UTC)", () => {
  assert.equal(isOfficialSlot("2026-11-16 01:00:11"), true);
  assert.equal(isOfficialSlot("2026-11-15 08:00:52"), true);
  assert.equal(isOfficialSlot("2026-11-15 03:12:00"), false);   // a manual rerun at 12:12 KST
  assert.equal(isOfficialSlot("2026-11-15 00:59:59"), false);
});

test("pickOfficial: newest slot post is current, the one before is previous", () => {
  const rows = [
    { t: "2026-11-16 03:12:00" },   // manual rerun, ignored
    { t: "2026-11-16 01:00:11" },
    { t: "2026-11-15 08:00:52" },
    { t: "2026-11-15 01:00:10" },
  ];
  const p = pickOfficial(rows);
  assert.equal(p.current?.t, "2026-11-16 01:00:11");
  assert.equal(p.previous?.t, "2026-11-15 08:00:52");
});

test("pickOfficial: order of the input does not matter; one or no post", () => {
  assert.equal(pickOfficial([{ t: "2026-11-15 08:00:52" }, { t: "2026-11-16 01:00:11" }]).current?.t, "2026-11-16 01:00:11");
  assert.deepEqual(pickOfficial([{ t: "2026-11-16 01:00:11" }]), { current: { t: "2026-11-16 01:00:11" }, previous: null });
  assert.deepEqual(pickOfficial([]), { current: null, previous: null });
});

test("live count is shown only when its cutoff is after the official post", () => {
  // 10:00–10:59 KST: the hourly cutoff 01:00:00 is before the post at 01:00:11
  assert.equal(liveIsNewer("2026-11-16 01:00:00", "2026-11-16 01:00:11"), false);
  assert.equal(liveIsNewer("2026-11-16 02:00:00", "2026-11-16 01:00:11"), true);
});

test("dayWord: today / yesterday / a date, by the KST calendar", () => {
  const now = new Date("2026-11-16T02:30:00Z");   // 11:30 KST, 16 Nov
  assert.equal(dayWord("2026-11-16 01:00:11", now), "today");
  assert.equal(dayWord("2026-11-15 08:00:52", now), "yesterday");
  assert.equal(dayWord("2026-11-14 08:00:52", now), "2026-11-14");
  // 00:30 KST on 16 Nov is still 15 Nov in UTC; KST decides
  assert.equal(dayWord("2026-11-15 08:00:52", new Date("2026-11-15T15:30:00Z")), "yesterday");
});
