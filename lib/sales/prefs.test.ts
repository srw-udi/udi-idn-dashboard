import { test } from "node:test";
import assert from "node:assert/strict";
import { SALES_CARDS, parseHiddenCards, parseTargets, parseTargetsForm, toggleCard } from "./prefs";
import { GLOBAL_TARGETS } from "./global";

test("hidden cards: known ones only, once each; a toggle hides or shows one", () => {
  assert.deepEqual(parseHiddenCards(null), []);
  assert.deepEqual(parseHiddenCards("nope"), []);
  assert.deepEqual(parseHiddenCards(JSON.stringify(["pool.weekly", "x", "pool.weekly", "global.status"])), ["pool.weekly", "global.status"]);
  assert.deepEqual(toggleCard([], "pool.weekly", true), ["pool.weekly"]);
  assert.deepEqual(toggleCard(["pool.weekly", "pool.kpis"], "pool.weekly", false), ["pool.kpis"]);
  assert.ok(SALES_CARDS.includes("pool.weekly"));
});

test("targets: stored values, else HQ's draft; bad stored values fall back one by one", () => {
  assert.deepEqual(parseTargets(null), GLOBAL_TARGETS);
  assert.deepEqual(parseTargets(JSON.stringify({ year: 2027, contacted: 600, leads: -1, converted: "x" })),
    { ...GLOBAL_TARGETS, year: 2027, contacted: 600 });
});

test("the targets form: whole numbers, the KRW amount with dots or commas, a sensible year", () => {
  const ok = parseTargetsForm({ year: "2027", contacted: "600", leads: "200", converted: "20", convertedKrw: "16.000.000.000" });
  assert.deepEqual(ok, { ok: true, targets: { year: 2027, contacted: 600, leads: 200, converted: 20, convertedKrw: 16_000_000_000 } });
  const bad = parseTargetsForm({ year: "27", contacted: "-3", leads: "abc", converted: "1.5", convertedKrw: "" });
  assert.deepEqual(bad.ok ? [] : bad.errors.sort(), ["contacted", "converted", "convertedKrw", "leads", "year"]);
});
