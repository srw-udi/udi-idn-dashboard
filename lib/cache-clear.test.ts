// revalidatePath also throws away every unstable_cache entry read by that path:
// one click on the theme button made the next Action AI view recount the whole
// LMS (~7 s), and a saved lead made Sales read HQ's sheet again. Pages here are
// all dynamic, so an action only needs refresh() (next/cache).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

test("no action clears the counted figures to show its change", () => {
  const bad = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && readFileSync(path.join("app", f), "utf8").includes("revalidatePath("));
  assert.deepEqual(bad, []);
});
