import { test } from "node:test";
import assert from "node:assert/strict";
import { SALES_TABS, applyTranslation, canSeeTab, homeOf, moveTab, parseSalesTabs, renameTab, setMembersOnly, tabLabel, tabOf, tabQuery, visibleTabs } from "./tabs";

test("the stored setting is read safely: unknown tabs dropped, missing ones added in the default order", () => {
  assert.deepEqual(parseSalesTabs(null).order, [...SALES_TABS]);
  assert.deepEqual(parseSalesTabs("not json").order, [...SALES_TABS]);
  const c = parseSalesTabs(JSON.stringify({ order: ["global", "x", "contacts", "global"], names: { contacts: { id: "Orang!", xx: "?" } } }));
  assert.deepEqual([...c.order].sort(), [...SALES_TABS].sort());
  assert.ok(c.order.indexOf("global") < c.order.indexOf("contacts"));
  assert.deepEqual(c.names.contacts, { id: "Orang!" });
});

test("an order saved before a tab existed: the new tab takes its built-in place, so the first page is not pushed to the end", () => {
  const c = parseSalesTabs(JSON.stringify({ order: ["week", "plan", "contacts", "clients", "partners", "rfps", "global"], membersOnly: ["plan"] }));
  assert.deepEqual(c.order, [...SALES_TABS]);
  assert.deepEqual(c.membersOnly, []);
  // who could not see "Contact this week" does not see Follow-ups either
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["week", "plan"] })).membersOnly, ["followups"]);
});

test("a tab moves one place up or down; the ends stay put", () => {
  const c = parseSalesTabs(null);
  const [first, second] = c.order, last = c.order.at(-1)!;
  assert.deepEqual(moveTab(c, second, -1).order.slice(0, 2), [second, first]);
  assert.deepEqual(moveTab(c, first, -1).order, c.order);
  assert.deepEqual(moveTab(c, last, 1).order, c.order);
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

test("the home page is the first tab one can see", () => {
  const c = setMembersOnly(parseSalesTabs(null), "followups", true);
  assert.equal(homeOf(parseSalesTabs(null), true), SALES_TABS[0]);
  assert.ok(!visibleTabs(c, false).includes("followups"));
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

test("members choose which tabs HQ (viewers) sees", () => {
  const c = parseSalesTabs(null);
  assert.deepEqual(c.membersOnly, []);
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["global", "x", "global"] })).membersOnly, ["global"]);
  const d = setMembersOnly(c, "global", true);
  assert.deepEqual(visibleTabs(d, false), SALES_TABS.filter((t) => t !== "global" && t !== "contacts"));
  assert.deepEqual(visibleTabs(d, true), SALES_TABS);
  assert.equal(canSeeTab(d, "global", false), false);
  assert.equal(canSeeTab(d, "global", true), true);
});

test("HQ with every tab members-only has no home; members always have one", () => {
  const all = SALES_TABS.reduce((c, t) => setMembersOnly(c, t, true), parseSalesTabs(null));
  assert.equal(homeOf(all, false), null);
  assert.equal(homeOf(all, true), SALES_TABS[0]);
});

test("the tab a list belongs to", () => {
  assert.equal(tabOf({ view: "pool", pipeline: "rfps" }), "rfps");
  assert.equal(tabOf({ view: "global", pipeline: "clients" }), "global");
  assert.equal(tabOf({ view: "plan", pipeline: "clients" }), "followups");   // setting dates belongs to the follow-ups
});

test("the contacts tab is never open to viewers, even in a setting stored before it existed or edited by hand", () => {
  for (const raw of [null, JSON.stringify({ membersOnly: [] }), JSON.stringify({ membersOnly: ["plan"], order: ["contacts"] })]) {
    const c = parseSalesTabs(raw);
    assert.equal(canSeeTab(c, "contacts", false), false);
    assert.ok(!visibleTabs(c, false).includes("contacts"));
    assert.ok(visibleTabs(c, true).includes("contacts"));
  }
  assert.notEqual(homeOf(parseSalesTabs(JSON.stringify({ order: ["contacts"], membersOnly: [] })), false), "contacts");
});
