import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtIdr } from "../format";
import { HQ_RATE, idrOf, mondayToFetch, parseWeekly, readWeekly, rpRate, type Weekly } from "./rupiah";

const AT = "2026-12-30T02:12:00.000Z", MON = "2026-12-28";
const week: Weekly = { week: MON, day: MON, idr: 12.5, at: AT };

test("rupiah typed by hand is shown as typed; won is converted, at HQ's rate when there is no other", () => {
  assert.equal(idrOf({ krw: 1_935_500, local: 24_000_000 }, 0.079), 24_000_000);
  assert.equal(idrOf({ krw: 2_212_000, local: null }, null), 28_000_000);
  assert.equal(idrOf({ krw: 2_212_000, local: null }, 0.08), 27_650_000);
  assert.equal(idrOf({ krw: 0, local: null }, null), 0);
  assert.equal(idrOf({ krw: null, local: null }, 0.08), null);
});

test("Monday's rate first, then the one members set, then HQ's", () => {
  assert.deepEqual([rpRate(week, 0.09).rate, rpRate(null, 0.09).rate, rpRate(null, null).rate], [0.08, 0.09, HQ_RATE]);
  assert.deepEqual([rpRate(week, 0.09).from, rpRate(null, 0.09).from, rpRate(null, null).from], ["week", "set", "hq"]);
});

test("one rate a week: fetched when this week has none, whatever the day", () => {
  assert.equal(mondayToFetch(null, "2026-12-30"), MON);
  assert.equal(mondayToFetch(week, "2027-01-03"), null);
  assert.equal(mondayToFetch(week, "2027-01-04"), "2027-01-04");
});

test("the answer: Monday's own; Friday's on Monday morning counts for last week; a holiday's from Tuesday on is this week's", () => {
  const body = (date: string, IDR: unknown = 13.7734) => ({ date, rates: { IDR } });
  assert.deepEqual(readWeekly(body(MON), MON, MON, AT), { week: MON, day: MON, idr: 13.7734, at: AT });
  assert.equal(readWeekly(body("2026-12-25"), MON, MON, AT)!.week, "2026-12-21");
  assert.equal(readWeekly(body("2026-12-25"), MON, "2026-12-29", AT)!.week, MON);
  for (const bad of [null, {}, body("x"), body(MON, "13"), body(MON, 0), body(MON, 0.07), body("2026-12-29")]) assert.equal(readWeekly(bad, MON, "2026-12-30", AT), null);
});

test("a saved rate is read back; anything broken is no rate", () => {
  assert.deepEqual(parseWeekly(JSON.stringify(week)), week);
  for (const bad of [null, "", "{", "{}", "null", JSON.stringify({ ...week, idr: "13" }), JSON.stringify({ ...week, at: "x" })]) assert.equal(parseWeekly(bad), null);
});

test("rupiah is short, in the reader's language", () => {
  const plain = (s: string) => s.replace(/\s/g, " ");
  assert.equal(plain(fmtIdr(180_000_000, "id")), "Rp 180 jt");
  assert.equal(plain(fmtIdr(1_250_000_000, "id")), "Rp 1,3 M");
  assert.equal(plain(fmtIdr(180_000_000, "en")), "Rp 180M");
  assert.equal(plain(fmtIdr(180_000_000, "ko")), "Rp 1.8억");
});
