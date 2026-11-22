import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HIDDEN, canToggleTabs, draftLang, dummyViewOf, hiddenFromEnv, injectHiddenTabs, parseHidden, toggleTab, visibleDummyViews } from "./tabs";

test("priorities and sprint start hidden", () => {
  assert.deepEqual(DEFAULT_HIDDEN, ["priorities", "sprint"]);
  assert.deepEqual(hiddenFromEnv({}), ["priorities", "sprint"]);
});

test("HIDDEN_TABS overrides the default; empty string shows every tab", () => {
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: "sprint" }), ["sprint"]);
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: "" }), []);
  assert.deepEqual(hiddenFromEnv({ HIDDEN_TABS: " Priorities , sales, sprint " }), ["priorities", "sprint"]);
});

test("only known toggleable tabs survive parsing, once each, in a fixed order", () => {
  assert.deepEqual(parseHidden("sprint,priorities,sprint,learners,map"), ["priorities", "sprint"]);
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
