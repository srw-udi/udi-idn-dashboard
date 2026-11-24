// The AI-written summary and suggestions on top of the computed next actions:
// what goes to the model (aggregates only), what comes back, and when to ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adviceInput, advicePrompt, parseAdviceReply, adviceText, shouldGenerate, type Advice } from "./advice";
import { nextActions } from "./actions";
import { combine, rankIssues } from "./combine";
import { LEGACY } from "./legacy";
import { DATALABS_RUN } from "./datalabs";

const c = combine({ ...DATALABS_RUN.quality.launchpad, validCompleters: LEGACY.launchpadValidCompleters.value }, LEGACY.quality);
const all = nextActions(rankIssues(c));
const input = adviceInput({ t: "2026-11-25 01:00:00", all: { combined: c, actions: all }, camp: null, links: [], last7: { join: 120, start: 80, complete: 30 }, previousSummary: null });

test("the input carries only totals and the computed losses, keyed scope:issue", () => {
  assert.deepEqual(input.actions.map((a) => a.key), ["all:start", "all:out", "all:mid", "all:s1"]);
  assert.equal(input.actions[0].lost, 3542);
  assert.equal(input.funnel.all.signups, c.signups.total);
  assert.equal(input.funnel.camp, null);
  assert.doesNotMatch(JSON.stringify(input), /@/);   // no e-mail, no person
});

test("the prompt asks for every key in all three languages", () => {
  const { system, user } = advicePrompt(input);
  for (const k of ["all:start", "all:out", "all:mid", "all:s1"]) assert.match(system + user, new RegExp(k));
  assert.match(system, /"en"[^]*"id"[^]*"ko"/);
});

const tri = (s: string) => ({ en: s, id: s + " (id)", ko: s + " (ko)" });
const good = {
  summary: tri("Most people are lost before the first lesson."),
  items: { "all:start": tri("Message non-starters"), "all:out": tri("Deploy clinic"), "all:mid": tri("Remind"), "all:s1": tri("Fix step 3") },
};

test("a complete reply is kept, trimmed and capped", () => {
  const a = parseAdviceReply({ ...good, summary: { ...good.summary, en: "  x".padEnd(2000, "y") } }, input);
  assert.ok(a);
  assert.equal(a.summary.en.length, 800);
  assert.equal(a.items["all:out"].id, "Deploy clinic (id)");
});

test("a reply missing a language or an action is dropped whole", () => {
  assert.equal(parseAdviceReply({ ...good, summary: { en: "a", id: "b" } }, input), null);
  const three = Object.fromEntries(Object.entries(good.items).filter(([k]) => k !== "all:s1"));
  assert.equal(parseAdviceReply({ ...good, items: three }, input), null);
  assert.equal(parseAdviceReply({ ...good, items: { ...good.items, "all:mid": { ...tri("x"), ko: " " } } }, input), null);
  assert.equal(parseAdviceReply("nope", input), null);
});

test("keys the model invents are left out", () => {
  const a = parseAdviceReply({ ...good, items: { ...good.items, "camp:start": tri("extra") } }, input);
  assert.deepEqual(Object.keys(a!.items).sort(), ["all:mid", "all:out", "all:s1", "all:start"]);
});

test("the suggestion for an action in a language, or null to use the standard text", () => {
  const a = parseAdviceReply(good, input) as Advice;
  assert.equal(adviceText(a, "all", "start", "ko"), "Message non-starters (ko)");
  assert.equal(adviceText(a, "camp", "start", "en"), null);
  assert.equal(adviceText(null, "all", "start", "en"), null);
});

test("ask the model once per Slack post; retry a failed or stuck try after 10 minutes", () => {
  const now = new Date("2026-11-25T01:30:00Z");
  assert.equal(shouldGenerate(null, now), true);
  assert.equal(shouldGenerate({ status: "ready", updatedAt: new Date("2026-11-25T01:05:00Z") }, now), false);
  assert.equal(shouldGenerate({ status: "pending", updatedAt: new Date("2026-11-25T01:25:00Z") }, now), false);
  assert.equal(shouldGenerate({ status: "pending", updatedAt: new Date("2026-11-25T01:15:00Z") }, now), true);
  assert.equal(shouldGenerate({ status: "failed", updatedAt: new Date("2026-11-25T01:19:59Z") }, now), true);
  assert.equal(shouldGenerate({ status: "failed", updatedAt: new Date("2026-11-25T01:25:00Z") }, now), false);
});

test("an admin's 'generate now' asks again even when ready or failed a minute ago, but never beside a try still running", () => {
  const now = new Date("2026-11-25T01:30:00Z");
  const force = { force: true };
  assert.equal(shouldGenerate(null, now, force), true);
  assert.equal(shouldGenerate({ status: "ready", updatedAt: new Date("2026-11-25T01:29:00Z") }, now, force), true);
  assert.equal(shouldGenerate({ status: "failed", updatedAt: new Date("2026-11-25T01:29:00Z") }, now, force), true);
  assert.equal(shouldGenerate({ status: "pending", updatedAt: new Date("2026-11-25T01:25:00Z") }, now, force), false);
  assert.equal(shouldGenerate({ status: "pending", updatedAt: new Date("2026-11-25T01:15:00Z") }, now, force), true);   // stuck
});

test("campaign links go to the model as their own funnels and keys link:CODE:issue", () => {
  const link = { combined: c, actions: all.slice(0, 2) };
  const x = adviceInput({ t: "2026-11-25 01:00:00", all: { combined: c, actions: all }, camp: null,
    links: [{ code: "SQD-CHLG", label: "Squad challenge", ...link }], last7: null, previousSummary: null });
  assert.deepEqual(x.actions.slice(-2).map((a) => a.key), ["link:SQD-CHLG:start", "link:SQD-CHLG:out"]);
  assert.equal(x.funnel.links[0].code, "SQD-CHLG");
  assert.equal(x.funnel.links[0].label, "Squad challenge");
  const reply = { summary: tri("s"), items: Object.fromEntries(x.actions.map((a) => [a.key, tri(a.key)])) };
  assert.equal(adviceText(parseAdviceReply(reply, x), "link:SQD-CHLG", "out", "id"), "link:SQD-CHLG:out (id)");
});
