// Netra's own usage per day: GET /v1/usage only gives lifetime counts, so the
// dashboard keeps the first and last reading of each Jakarta day and takes the
// difference.
import { test } from "node:test";
import assert from "node:assert/strict";
import { netraDaily, parseReadings, recordReading, type Readings } from "./netra-daily";

const r = (total: number, input = total, output = 0, cached = 0) => ({ input, output, cached, total });

test("the first reading of a day opens it; later ones move its last reading", () => {
  let s: Readings = {};
  s = recordReading(s, r(1000), new Date("2026-11-25T00:30:00Z"));   // 07:30 WIB, 25 Nov
  s = recordReading(s, r(1500), new Date("2026-11-25T05:00:00Z"));
  assert.deepEqual(Object.keys(s), ["2026-11-25"]);
  assert.equal(s["2026-11-25"].first.total, 1000);
  assert.equal(s["2026-11-25"].last.total, 1500);
  assert.equal(s["2026-11-25"].first.at, "2026-11-25T00:30:00.000Z");
});

test("a day's usage: from the day before's last reading, or from its own first reading on the first day", () => {
  let s: Readings = {};
  s = recordReading(s, r(1000, 800, 200), new Date("2026-11-24T10:00:00Z"));   // 17:00 WIB 24 Nov
  s = recordReading(s, r(1200, 950, 250), new Date("2026-11-24T16:00:00Z"));   // 23:00 WIB 24 Nov
  s = recordReading(s, r(1300, 1000, 300), new Date("2026-11-24T18:00:00Z"));  // 01:00 WIB 25 Nov
  s = recordReading(s, r(2000, 1500, 500), new Date("2026-11-25T08:00:00Z"));  // 15:00 WIB 25 Nov
  const d = netraDaily(s);
  assert.deepEqual(d.map((x) => [x.day, x.total, x.input, x.output, x.partial]), [
    ["2026-11-25", 800, 550, 250, false],   // 2000 − 1200 (24 Nov's last)
    ["2026-11-24", 200, 150, 50, true],     // 1200 − 1000, only since 17:00 WIB
  ]);
  assert.equal(d[1].since, "2026-11-24T10:00:00.000Z");
});

test("a reset or new key (counts go down) counts from that day's first reading", () => {
  let s: Readings = {};
  s = recordReading(s, r(5000), new Date("2026-11-24T10:00:00Z"));
  s = recordReading(s, r(100), new Date("2026-11-25T01:00:00Z"));
  s = recordReading(s, r(300), new Date("2026-11-25T05:00:00Z"));
  assert.equal(netraDaily(s)[0].total, 200);
  assert.equal(netraDaily(s)[0].partial, true);
});

test("only the last 40 days are kept; stored text that is not readings is ignored", () => {
  let s: Readings = {};
  for (let i = 0; i < 45; i++) s = recordReading(s, r(i * 10), new Date(Date.UTC(2026, 9, 1 + i, 3)));
  assert.equal(Object.keys(s).length, 40);
  assert.equal(Object.keys(s)[0], "2026-10-06");
  assert.deepEqual(parseReadings("nope"), {});
  assert.deepEqual(parseReadings(null), {});
  assert.deepEqual(parseReadings(JSON.stringify(s)), s);
});
