import { test } from "node:test";
import assert from "node:assert/strict";
import { THEMES, injectTheme, isTheme, parseTheme, themeAttr } from "./theme";

test("three choices, in the order the header shows them", () => {
  assert.deepEqual(THEMES, ["light", "dark", "system"]);
});

test("only the three known values are themes", () => {
  for (const t of THEMES) assert.equal(isTheme(t), true);
  for (const v of ["", "Dark", "auto", null, undefined, 1]) assert.equal(isTheme(v), false);
});

test("a missing or unknown cookie follows the system setting", () => {
  assert.equal(parseTheme(undefined), "system");
  assert.equal(parseTheme("purple"), "system");
  assert.equal(parseTheme("dark"), "dark");
});

test("light and dark pin data-theme; system leaves it off so the media query decides", () => {
  assert.equal(themeAttr("light"), "light");
  assert.equal(themeAttr("dark"), "dark");
  assert.equal(themeAttr("system"), undefined);
});

test("the draft page gets the same data-theme on its <html>", () => {
  const html = '<!doctype html>\n<html lang="en">\n<head>';
  assert.equal(injectTheme(html, "dark"), '<!doctype html>\n<html lang="en" data-theme="dark">\n<head>');
  assert.equal(injectTheme(html, "light"), '<!doctype html>\n<html lang="en" data-theme="light">\n<head>');
  assert.equal(injectTheme(html, "system"), html);
});
