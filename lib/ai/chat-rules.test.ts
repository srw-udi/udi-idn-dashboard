// The chat's history (5 per member, 3 per guest), who may ask, who is asking, and the daily limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_THREADS, capCheck, capFor, chatAllowed, keepFor, nameFromEmail, parseCapForm, parseCaps, parseKeepForm, salesScope, threadTitle, threadsToDrop, tracksFor } from "./chat-rules";
import { parseSalesTabs } from "@/lib/sales/tabs";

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
  assert.deepEqual(parseCaps("nope"), parseCaps(null));
  assert.equal(parseCaps('{"defaultIdr": -1}').defaultIdr, null);
  assert.deepEqual(parseCaps('{"defaultIdr": -1, "people": {"a@b": "x", "c@d": 0}}').people, { "c@d": 0 });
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

test("guests (viewers): on unless turned off; their limit is their own default, else the members' default", () => {
  const none = parseCaps(null);
  assert.equal(none.guestsOn, true);
  assert.equal(chatAllowed(none, "viewer"), true);
  assert.equal(chatAllowed({ ...none, guestsOn: false }, "viewer"), false);
  assert.equal(chatAllowed({ ...none, guestsOn: false }, "editor"), true);
  assert.equal(chatAllowed({ ...none, guestsOn: false }, "admin"), true);
  const caps = parseCaps(JSON.stringify({ defaultIdr: 5000, guestIdr: 2000, people: {} }));
  assert.equal(capFor(caps, "hq@udimpact.ai", "viewer"), 2000);
  assert.equal(capFor({ ...caps, guestIdr: null }, "hq@udimpact.ai", "viewer"), 5000);
  assert.equal(capFor(parseCaps(JSON.stringify({ guestsOn: false })), "x@udimpact.ai", "viewer"), null);
  assert.equal(parseCaps(JSON.stringify({ guestsOn: false })).guestsOn, false);
  assert.equal(parseCaps(JSON.stringify({ guestsOn: "no" })).guestsOn, true);
});

test("history kept: 5 for members and 3 for guests by default; an admin may set 1–20", () => {
  const none = parseCaps(null);
  assert.equal(keepFor(none, "editor"), 5);
  assert.equal(keepFor(none, "admin"), 5);
  assert.equal(keepFor(none, "viewer"), 3);
  const set = parseCaps(JSON.stringify({ keepMember: 8, keepGuest: 1 }));
  assert.equal(keepFor(set, "editor"), 8);
  assert.equal(keepFor(set, "viewer"), 1);
  const bad = parseCaps(JSON.stringify({ keepMember: 0, keepGuest: 99 }));
  assert.equal(keepFor(bad, "editor"), 5);
  assert.equal(keepFor(bad, "viewer"), 3);
  assert.deepEqual(parseKeepForm("4"), { ok: true, n: 4 });
  assert.deepEqual(parseKeepForm(" 20 "), { ok: true, n: 20 });
  assert.deepEqual(parseKeepForm(""), { ok: true, n: null });
  assert.deepEqual(parseKeepForm("0"), { ok: false });
  assert.deepEqual(parseKeepForm("21"), { ok: false });
  assert.deepEqual(parseKeepForm("x"), { ok: false });
});

test("a guest's chat gets only the Sales pipelines whose list is open to guests", () => {
  const tabs = parseSalesTabs(null);
  assert.equal(salesScope([], tabs, false), null);
  assert.equal(salesScope(["sales"], tabs, false), null);
  assert.deepEqual(salesScope([], tabs, true), ["clients", "partners", "rfps"]);
  assert.deepEqual(salesScope(["sales", "non-sales"], tabs, true), []);
  assert.deepEqual(salesScope(["sales"], tabs, true), ["clients", "partners", "rfps"]);
  assert.deepEqual(tracksFor(["sales"], true), ["non_sales"]);   // the leads of the hidden menu stay out
  assert.deepEqual(tracksFor([], true), ["sales", "non_sales"]);
  assert.equal(tracksFor(["sales"], false), null);
  assert.deepEqual(salesScope([], { ...tabs, membersOnly: ["accounts"] }, true), []);
});
