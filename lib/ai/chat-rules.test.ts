// The chat's history (5 per person), who is asking, and the daily limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_THREADS, capCheck, capFor, nameFromEmail, parseCapForm, parseCaps, threadTitle, threadsToDrop } from "./chat-rules";

test("a name from the e-mail: the part before @, words capitalised", () => {
  assert.equal(nameFromEmail("sandy@udimpact.ai"), "Sandy");
  assert.equal(nameFromEmail("dinda.ayu@udimpact.ai"), "Dinda Ayu");
  assert.equal(nameFromEmail("kusuma_w@udimpact.ai"), "Kusuma W");
});

test("history: the newest 5 stay, the oldest go", () => {
  assert.equal(MAX_THREADS, 5);
  const t = (id: string, h: number) => ({ id, updatedAt: new Date(Date.UTC(2026, 10, 25, h)) });
  assert.deepEqual(threadsToDrop([t("a", 1), t("b", 6), t("c", 3), t("d", 4), t("e", 5), t("f", 2), t("g", 7)]).sort(), ["a", "f"]);
  assert.deepEqual(threadsToDrop([t("a", 1)]), []);
});

test("a chat's title is its first question, on one line, cut at 60", () => {
  assert.equal(threadTitle("  Ringkas\nminggu ini  "), "Ringkas minggu ini");
  assert.equal(threadTitle("x".repeat(80)).length, 60);
});

test("limits: an admin has none; a member has their own, else the default", () => {
  const caps = parseCaps(JSON.stringify({ defaultIdr: 5000, people: { "dinda@udimpact.ai": 10000 } }));
  assert.equal(capFor(caps, "sandy@udimpact.ai", "admin"), null);
  assert.equal(capFor(caps, "dinda@udimpact.ai", "editor"), 10000);
  assert.equal(capFor(caps, "kusuma@udimpact.ai", "editor"), 5000);
  assert.equal(capFor(parseCaps(null), "kusuma@udimpact.ai", "editor"), null);
  assert.deepEqual(parseCaps("nope"), { defaultIdr: null, people: {} });
  assert.deepEqual(parseCaps('{"defaultIdr": -1, "people": {"a@b": "x", "c@d": 0}}'), { defaultIdr: null, people: { "c@d": 0 } });
});

test("the check before each question: reached at or above the limit; no rate means the limit cannot be applied", () => {
  assert.deepEqual(capCheck(5000, 4999, true), { allowed: true, remainingIdr: 1 });
  assert.deepEqual(capCheck(5000, 5000, true), { allowed: false, remainingIdr: 0 });
  assert.deepEqual(capCheck(0, 0, true), { allowed: false, remainingIdr: 0 });
  assert.deepEqual(capCheck(null, 99999, true), { allowed: true, remainingIdr: null });
  assert.deepEqual(capCheck(5000, 0, false), { allowed: true, remainingIdr: null, noRate: true });
});

test("the admin's form: rupiah with dots or spaces, blank = default (or no default)", () => {
  assert.deepEqual(parseCapForm("5.000"), { ok: true, idr: 5000 });
  assert.deepEqual(parseCapForm(" 12 500 "), { ok: true, idr: 12500 });
  assert.deepEqual(parseCapForm(""), { ok: true, idr: null });
  assert.deepEqual(parseCapForm("abc"), { ok: false });
  assert.deepEqual(parseCapForm("-5"), { ok: false });
});
