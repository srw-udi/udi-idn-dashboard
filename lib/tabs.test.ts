import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_TABS, DEFAULT_HIDDEN, canToggleTabs, checkTabChange, draftLang, dummyViewOf, hiddenFromEnv, homeHref, injectHiddenTabs, parseHidden, parseTopTabs, tabHref, toggleTab, visibleDummyViews, visibleTabs } from "./tabs";
import { translator, type Key } from "./i18n";
import { moveTab, renameTab, tabLabel } from "./tab-names";

test("priorities and sprint start hidden", () => {
  assert.deepEqual(DEFAULT_HIDDEN, ["priorities", "sprint"]);
  assert.deepEqual(hiddenFromEnv({}), ["priorities", "sprint"]);
});

test("HIDDEN_TABS overrides the default; empty string shows every tab", () => {
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: "sprint" }), ["sprint"]);
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: "" }), []);
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: " Priorities , sales, sprint " }), ["priorities", "sales", "sprint"]);
});

test("only known tabs survive parsing, once each, in the tab bar's order", () => {
  assert.deepEqual(parseHidden("sprint,priorities,sprint,learners,map,KPI"), ["kpi", "priorities", "map", "sprint"]);
});

test("only sandy@udimpact.ai can change which tabs are hidden", () => {
  assert.equal(canToggleTabs("sandy@udimpact.ai"), true);
  assert.equal(canToggleTabs(" Sandy@UDIMPACT.ai "), true);
  assert.equal(canToggleTabs("dinda@udimpact.ai"), false);
  assert.equal(canToggleTabs("kusuma@udimpact.ai"), false);
  assert.equal(canToggleTabs(""), false);
});

test("toggleTab shows or hides one tab", () => {
  assert.deepEqual(toggleTab(["priorities", "sprint"], "sprint", false), ["priorities"]);
  assert.deepEqual(toggleTab(["priorities"], "sprint", true), ["priorities", "sprint"]);
  assert.deepEqual(toggleTab([], "priorities", true), ["priorities"]);
});

test("the hidden list goes into the draft page before its first script", () => {
  const html = "<head><style></style></head><body><script>const VIEWS = [];</script></body>";
  const out = injectHiddenTabs(html, ["priorities", "sprint"]);
  assert.equal(out, '<head><style></style></head><body><script>window.HIDDEN_VIEWS=["priorities","sprint"];</script><script>const VIEWS = [];</script></body>');
});

test("the tab bar: Action AI first, then the draft's tabs minus the hidden ones", () => {
  assert.deepEqual(visibleDummyViews(["priorities", "sprint"]), ["map", "projects", "sales", "definitions"]);
  assert.deepEqual(visibleDummyViews([]), ["priorities", "map", "projects", "sales", "sprint", "definitions"]);
});

test("a path names a dummy view only when it is shown", () => {
  assert.equal(dummyViewOf("map", ["priorities", "sprint"]), "map");
  assert.equal(dummyViewOf("sprint", ["priorities", "sprint"]), null);
  assert.equal(dummyViewOf("sprint", []), "sprint");
  assert.equal(dummyViewOf("learners", []), null);
  assert.equal(dummyViewOf("admin", []), null);
});

test("the draft only speaks English and Korean", () => {
  assert.equal(draftLang("ko"), "ko");
  assert.equal(draftLang("id"), "en");
  assert.equal(draftLang("en"), "en");
});

test("embedding adds the embed flag next to the hidden list", () => {
  const out = injectHiddenTabs("<body><script>x</script>", ["sprint"], { embed: true });
  assert.ok(out.startsWith('<body><script>window.HIDDEN_VIEWS=["sprint"];window.EMBEDDED=true;</script>'));
});

test("every tab can be shown or hidden, Action AI included", () => {
  assert.deepEqual(ALL_TABS, ["kpi", "priorities", "map", "projects", "sales", "non-sales", "sprint", "definitions"]);
  assert.deepEqual(visibleTabs(["priorities", "sprint"]), ["kpi", "map", "projects", "sales", "non-sales", "definitions"]);
  assert.deepEqual(visibleTabs(["kpi", "sales"]), ["priorities", "map", "projects", "non-sales", "sprint", "definitions"]);
  assert.equal(tabHref("kpi"), "/");
  assert.equal(tabHref("sales"), "/sales");
  assert.equal(tabHref("non-sales"), "/non-sales");
  assert.equal(dummyViewOf("non-sales", []), null);   // a live page, not one of the draft's
});

test("hiding the last shown tab is refused; showing is always fine", () => {
  const allButMap = ALL_TABS.filter((t) => t !== "map");
  assert.equal(checkTabChange(allButMap, "map", true), "last_tab");
  assert.equal(checkTabChange(allButMap, "kpi", false), null);
  assert.equal(checkTabChange(["priorities"], "map", true), null);
  assert.deepEqual(toggleTab(["priorities"], "kpi", true), ["kpi", "priorities"]);
});

test("home is Action AI while shown, else the first shown tab", () => {
  assert.equal(homeHref([]), "/");
  assert.equal(homeHref(["kpi", "priorities"]), "/map");
  assert.equal(homeHref(["kpi", "priorities", "map", "projects"]), "/sales");
});

test("the tab bar's order and names: stored safely, built-in until changed", () => {
  const c = parseTopTabs(null);
  assert.deepEqual(c.order, [...ALL_TABS]);
  assert.deepEqual(parseTopTabs("{oops").order, [...ALL_TABS]);
  const stored = parseTopTabs(JSON.stringify({ order: ["sales", "nope", "kpi", "sales"], names: { sales: { id: "Penjualan" } } }));
  assert.deepEqual(stored.order, ["sales", "non-sales", "kpi", "priorities", "map", "projects", "sprint", "definitions"]);   // Non-Sales joins next to Sales
  assert.deepEqual(parseTopTabs(JSON.stringify({ order: ["non-sales", "kpi", "sales"] })).order.slice(0, 3), ["non-sales", "kpi", "sales"]);
  assert.equal(tabLabel(stored, "sales", "id"), "Penjualan");
  const moved = moveTab(c, "sales", -1);
  assert.deepEqual(moved.order.slice(2, 5), ["map", "sales", "projects"]);
  const named = renameTab(c, "kpi", "en", "Action AI KPIs");
  assert.equal(tabLabel(named, "kpi", "en"), "Action AI KPIs");
  assert.equal(tabLabel(named, "kpi", "ko"), null);   // waits for a translation
});

test("shown tabs and home follow the stored order", () => {
  const order = moveTab(moveTab(moveTab(parseTopTabs(null), "sales", -1), "sales", -1), "sales", -1).order;   // three steps up: right after Action AI
  assert.deepEqual(order.slice(0, 4), ["kpi", "sales", "priorities", "map"]);
  assert.deepEqual(visibleTabs(["priorities", "sprint"], order), ["kpi", "sales", "map", "projects", "non-sales", "definitions"]);
  assert.equal(homeHref(["kpi"], order), "/sales");
  assert.equal(homeHref([], ["map", ...ALL_TABS.filter((t) => t !== "map")]), "/map");
});

test("every tab has its name in the sidebar and in /admin, in all three languages", () => {
  for (const lang of ["en", "id", "ko"] as const) for (const tab of ALL_TABS) for (const key of [tab === "kpi" ? "nav.kpi" : `tab.${tab}`, `tabs.name.${tab}`]) {
    assert.ok(translator(lang)(key as Key), `${lang} ${key}`);
  }
});
