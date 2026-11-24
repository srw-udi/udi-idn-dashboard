import { test } from "node:test";
import assert from "node:assert/strict";
import { SALES_TABS, applyTranslation, homeOf, moveTab, parseSalesTabs, renameTab, tabLabel, tabQuery, visibleTabs } from "./tabs";

test("the stored setting is read safely: unknown tabs dropped, missing ones added in the default order", () => {
  assert.deepEqual(parseSalesTabs(null).order, [...SALES_TABS]);
  assert.deepEqual(parseSalesTabs("not json").order, [...SALES_TABS]);
  const c = parseSalesTabs(JSON.stringify({ order: ["global", "x", "week", "global"], names: { week: { id: "Minggu ini!", xx: "?" } } }));
  assert.deepEqual(c.order, ["global", "week", "plan", "clients", "partners", "rfps"]);
  assert.deepEqual(c.names.week, { id: "Minggu ini!" });
});

test("a tab moves one place up or down; the ends stay put", () => {
  const c = parseSalesTabs(null);
  assert.deepEqual(moveTab(c, "global", -1).order, ["week", "plan", "clients", "partners", "global", "rfps"]);
  assert.deepEqual(moveTab(c, "week", -1).order, c.order);
  assert.deepEqual(moveTab(c, "global", 1).order, c.order);
});

test("renaming in one language marks the other languages for translation", () => {
  const c = renameTab(parseSalesTabs(null), "clients", "id", "  Klien   besar ");
  assert.deepEqual(c.names.clients, { id: "Klien besar" });
  assert.deepEqual(c.stale.clients, ["en", "ko"]);
  assert.equal(tabLabel(c, "clients", "id"), "Klien besar");
  assert.equal(tabLabel(c, "clients", "en"), null);            // not translated yet: the built-in name shows
  const cleared = renameTab(c, "clients", "en", "");
  assert.equal(cleared.names.clients, undefined);               // empty: back to the built-in names everywhere
  assert.equal(cleared.stale.clients, undefined);
  assert.equal(renameTab(c, "clients", "id", "x".repeat(80)).names.clients?.id?.length, 40);
});

test("a translation fills only the languages waiting for one", () => {
  const c = renameTab(parseSalesTabs(null), "clients", "id", "Klien besar");
  const t = applyTranslation(c, "clients", { en: "Key clients", id: "SHOULD NOT REPLACE", ko: "주요 고객" });
  assert.deepEqual(t.names.clients, { id: "Klien besar", en: "Key clients", ko: "주요 고객" });
  assert.equal(t.stale.clients, undefined);
  assert.equal(tabLabel(t, "clients", "ko"), "주요 고객");
});

test("the plan tab is for members; the home page is the first tab one can see", () => {
  const c = moveTab(moveTab(parseSalesTabs(null), "plan", -1), "plan", 0);
  assert.deepEqual(c.order.slice(0, 2), ["plan", "week"]);
  assert.equal(homeOf(c, true), "plan");
  assert.equal(homeOf(c, false), "week");
  assert.ok(!visibleTabs(c, false).includes("plan"));
  assert.deepEqual(tabQuery("partners"), { view: "pool", pipeline: "partners" });
  assert.deepEqual(tabQuery("global"), { view: "global" });
});

test("an AI reply becomes names only when it has all three languages; the typed one is kept", async () => {
  const { readTranslation } = await import("./tabs");
  assert.deepEqual(readTranslation({ en: " Key  accounts ", id: "Klien utama", ko: "주요 고객" }, "en", "Key accounts"),
    { en: "Key accounts", id: "Klien utama", ko: "주요 고객" });
  assert.equal(readTranslation({ en: "Key accounts", id: "Klien utama", ko: "주요 고객" }, "id", "Klien besar")?.id, "Klien besar");
  assert.equal(readTranslation({ en: "x", id: "", ko: "y" }, "en", "x"), null);
  assert.equal(readTranslation({ en: "x", id: "y" }, "en", "x"), null);
  assert.equal(readTranslation("Sure!", "en", "x"), null);
  assert.equal(readTranslation(null, "en", "x"), null);
  assert.equal(readTranslation({ en: "x", id: "y".repeat(90), ko: "z" }, "en", "x")?.id.length, 40);
});
