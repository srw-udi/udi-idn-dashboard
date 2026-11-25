// The chat's answers are Markdown; rendered as React elements, never as raw HTML.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMarkdown, parseInline } from "./markdown";

test("blocks: headings, paragraphs, bullet and numbered lists, tables, code", () => {
  const b = parseMarkdown("## Ringkasan\nSatu baris\nlanjut\n\n- a\n- **b**\n\n1. x\n2. y\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\ncode\n```");
  assert.deepEqual(b.map((x) => x.type), ["h", "p", "ul", "ol", "table", "code"]);
  assert.deepEqual(b[0], { type: "h", level: 2, text: "Ringkasan" });
  assert.deepEqual(b[1], { type: "p", text: "Satu baris\nlanjut" });
  assert.deepEqual(b[2], { type: "ul", items: ["a", "**b**"] });
  assert.deepEqual(b[4], { type: "table", rows: [["A", "B"], ["1", "2"]] });
  assert.deepEqual(b[5], { type: "code", text: "code" });
});

test("inline: bold, italic and code; HTML stays text", () => {
  assert.deepEqual(parseInline("a **b** *c* `d` <script>"), [
    { t: "text", v: "a " }, { t: "b", v: "b" }, { t: "text", v: " " }, { t: "i", v: "c" }, { t: "text", v: " " }, { t: "code", v: "d" }, { t: "text", v: " <script>" },
  ]);
});

test("a half-streamed answer still parses", () => {
  assert.deepEqual(parseMarkdown("- one\n- tw").at(-1), { type: "ul", items: ["one", "tw"] });
  assert.deepEqual(parseInline("**unfinished"), [{ t: "text", v: "**unfinished" }]);
});
