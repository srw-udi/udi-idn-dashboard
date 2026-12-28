import { test } from "node:test";
import assert from "node:assert/strict";
import { SALES_TABS, applyTranslation, canSeeTab, homeOf, moveTab, navTabs, parseSalesTabs, renameTab, setMembersOnly, tabLabel, tabOf, tabQuery, visibleTabs } from "./tabs";

test("the stored setting is read safely: unknown tabs dropped, missing ones added in the default order", () => {
  assert.deepEqual(parseSalesTabs(null).order, [...SALES_TABS]);
  assert.deepEqual(parseSalesTabs("not json").order, [...SALES_TABS]);
  const c = parseSalesTabs(JSON.stringify({ order: ["global", "x", "contacts", "global"], names: { contacts: { id: "Orang!", xx: "?" } } }));
  assert.deepEqual([...c.order].sort(), [...SALES_TABS].sort());
  assert.ok(c.order.indexOf("global") < c.order.indexOf("contacts"));
  assert.deepEqual(c.names.contacts, { id: "Orang!" });
});

test("an order saved before a tab existed: the new tab takes its built-in place, so the first page is not pushed to the end", () => {
  const c = parseSalesTabs(JSON.stringify({ order: ["week", "plan", "clients", "partners", "rfps", "contacts", "global"], membersOnly: ["plan"] }));
  assert.deepEqual(c.order, [...SALES_TABS]);
  assert.deepEqual(c.membersOnly, []);
  // who could not see "Contact this week" does not see Follow-ups either
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["week", "plan"] })).membersOnly, ["home", "followups"]);
  // nor Accounts, when one of the three lists in it was closed to them
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["partners", "rfps"] })).membersOnly, ["accounts"]);
});

test("a tab moves one place up or down; the ends stay put", () => {
  const c = parseSalesTabs(null);
  const [first, second] = c.order, last = c.order.at(-1)!;
  assert.deepEqual(moveTab(c, second, -1).order.slice(0, 2), [second, first]);
  assert.deepEqual(moveTab(c, first, -1).order, c.order);
  assert.deepEqual(moveTab(c, last, 1).order, c.order);
});

test("renaming in one language marks the other languages for translation", () => {
  const c = renameTab(parseSalesTabs(null), "accounts", "id", "  Klien   besar ");
  assert.deepEqual(c.names.accounts, { id: "Klien besar" });
  assert.deepEqual(c.stale.accounts, ["en", "ko"]);
  assert.equal(tabLabel(c, "accounts", "id"), "Klien besar");
  assert.equal(tabLabel(c, "accounts", "en"), null);            // not translated yet: the built-in name shows
  const cleared = renameTab(c, "accounts", "en", "");
  assert.equal(cleared.names.accounts, undefined);               // empty: back to the built-in names everywhere
  assert.equal(cleared.stale.accounts, undefined);
  assert.equal(renameTab(c, "accounts", "id", "x".repeat(80)).names.accounts?.id?.length, 40);
});

test("a translation fills only the languages waiting for one", () => {
  const c = renameTab(parseSalesTabs(null), "accounts", "id", "Klien besar");
  const t = applyTranslation(c, "accounts", { en: "Key clients", id: "SHOULD NOT REPLACE", ko: "주요 고객" });
  assert.deepEqual(t.names.accounts, { id: "Klien besar", en: "Key clients", ko: "주요 고객" });
  assert.equal(t.stale.accounts, undefined);
  assert.equal(tabLabel(t, "accounts", "ko"), "주요 고객");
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
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["global", "x", "global"] })).membersOnly, ["home", "global"]);
  const d = setMembersOnly(c, "global", true);
  assert.deepEqual(visibleTabs(d, false), SALES_TABS.filter((t) => t !== "global" && t !== "contacts"));
  assert.deepEqual(visibleTabs(d, true), SALES_TABS);
  assert.equal(canSeeTab(d, "global", false), false);
  assert.equal(canSeeTab(d, "global", true), true);
});

test("the Global report opens from Accounts; alone it is a tab", () => {
  assert.ok(!navTabs(parseSalesTabs(null), true).includes("global"));
  assert.ok(navTabs(parseSalesTabs(JSON.stringify({ membersOnly: ["clients"] })), false).includes("global"));
});

test("HQ with every tab members-only has no home; members always have one", () => {
  const all = SALES_TABS.reduce((c, t) => setMembersOnly(c, t, true), parseSalesTabs(null));
  assert.equal(homeOf(all, false), null);
  assert.equal(homeOf(all, true), SALES_TABS[0]);
});

test("the tab a list belongs to", () => {
  assert.equal(tabOf({ view: "pool" }), "accounts");
  assert.equal(tabOf({ view: "global" }), "global");
  assert.equal(tabOf({ view: "plan" }), "followups");   // setting dates belongs to the follow-ups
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

test("Home stays closed to HQ with the figures it shows, until members decide about Home itself", () => {
  assert.deepEqual(parseSalesTabs(JSON.stringify({ order: ["followups", "global"], membersOnly: ["global"] })).membersOnly, ["home", "global"]);
  assert.deepEqual(parseSalesTabs(JSON.stringify({ order: ["home", "followups", "global"], membersOnly: ["global"] })).membersOnly, ["global"]);
  assert.deepEqual(parseSalesTabs(JSON.stringify({ membersOnly: ["contacts"] })).membersOnly, ["contacts"]);
});
