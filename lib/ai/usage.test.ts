// AI usage on the Netra key: tokens from each reply, an estimated cost from
// Netra's published prices, and the 30-day summary on /admin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateUsd, parseKeyUsage, parsePriceForm, parsePrices, parseRate, parseUsage, priceFor, summarizeUsage, userSpend, type Prices, type UsageRow } from "./usage";

test("tokens from a chat reply, cached and reasoning when the provider reports them", () => {
  assert.deepEqual(parseUsage({ usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42,
    prompt_tokens_details: { cached_tokens: 20 }, completion_tokens_details: { reasoning_tokens: 8 } } }),
    { prompt: 30, cached: 20, completion: 12, reasoning: 8 });
  assert.deepEqual(parseUsage({ usage: { prompt_tokens: 5, completion_tokens: 1 } }), { prompt: 5, cached: 0, completion: 1, reasoning: 0 });
  assert.equal(parseUsage({ choices: [] }), null);
  assert.equal(parseUsage(null), null);
});

const prices: Prices = { "deepseek/deepseek-v4.1-flash": { input: 0.3, cached: 0.05, output: 1.2 } };

test("estimated cost from the prices an admin entered (USD per million); cached input is part of the prompt", () => {
  const p = priceFor(prices, "deepseek/deepseek-v4.1-flash")!;
  // 1,000,000 prompt of which 400,000 cached, 100,000 out: 0.6*0.30 + 0.4*0.05 + 0.1*1.20 = 0.32
  assert.ok(Math.abs(estimateUsd({ prompt: 1_000_000, cached: 400_000, completion: 100_000, reasoning: 0 }, p) - 0.32) < 1e-9);
  assert.deepEqual(priceFor(prices, "deepseek/deepseek-v4.1-flash:agents"), p);   // same base model
  assert.equal(priceFor(prices, "some/unknown-model"), null);
  assert.equal(priceFor({}, "deepseek/deepseek-v4.1-flash"), null);             // nothing entered yet
});

test("stored prices and the admin's form: numbers ≥ 0, cached defaults to the input price, blank removes a model", () => {
  assert.deepEqual(parsePrices(null), {});
  assert.deepEqual(parsePrices("nope"), {});
  assert.deepEqual(parsePrices(JSON.stringify(prices)), prices);
  assert.deepEqual(parsePrices('{"m": {"input": -1, "cached": 0, "output": 1}}'), {});
  assert.deepEqual(parsePriceForm({ model: "m", input: "0,30", cached: "", output: "1.2" }), { ok: true, model: "m", price: { input: 0.3, cached: 0.3, output: 1.2 } });
  assert.deepEqual(parsePriceForm({ model: "m", input: "", cached: "", output: "" }), { ok: true, model: "m", price: null });
  assert.deepEqual(parsePriceForm({ model: "m", input: "abc", output: "1" }), { ok: false });
  assert.deepEqual(parsePriceForm({ model: " ", input: "1", output: "1" }), { ok: false });
});

test("the key's lifetime counts from GET /v1/usage (decimal strings)", () => {
  assert.deepEqual(parseKeyUsage({ key_id: "K", period: "lifetime", input_tokens: "12000", output_tokens: "3000", cached_tokens: "8000", total_tokens: "15000", as_of: "2026-11-04T10:00:00Z" }),
    { input: 12000, output: 3000, cached: 8000, total: 15000, asOf: "2026-11-04T10:00:00Z" });
  assert.equal(parseKeyUsage({ error: { message: "no" } }), null);
});

const row = (o: Partial<UsageRow>): UsageRow => ({
  at: new Date("2026-11-24T01:00:00Z"), feature: "advice", model: "deepseek/deepseek-v4.1-flash", ok: true,
  prompt: 1000, cached: 0, completion: 500, reasoning: 0, ms: 4000, ...o,
});

test("the 30-day summary: per feature and model, per Jakarta day, failures counted, cost only where priced", () => {
  const s = summarizeUsage(prices, [
    row({}),
    row({ feature: "translate", prompt: 100, completion: 20, at: new Date("2026-11-24T18:00:00Z") }),   // 25 Nov in Jakarta
    row({ ok: false, prompt: 0, completion: 0 }),
    row({ model: "some/unknown-model" }),
  ]);
  assert.equal(s.total.calls, 4);
  assert.equal(s.total.failed, 1);
  assert.equal(s.total.prompt, 2100);
  assert.equal(s.total.unpriced, 1);
  assert.ok(Math.abs(s.total.usd - (0.0003 + 0.0006 + 0.00003 + 0.000024)) < 1e-12);
  assert.deepEqual(s.byFeature.map((f) => [f.key, f.calls]), [["advice", 3], ["translate", 1]]);
  assert.deepEqual(s.byDay.map((d) => [d.key, d.calls]), [["2026-11-25", 1], ["2026-11-24", 3]]);
  assert.deepEqual(s.byModel.map((m) => m.key), ["deepseek/deepseek-v4.1-flash", "some/unknown-model"]);
});

test("the rupiah rate an admin entered, or none", () => {
  assert.equal(parseRate("16250"), 16250);
  assert.equal(parseRate("16250,5"), 16250.5);
  assert.equal(parseRate("0"), null);
  assert.equal(parseRate(""), null);
  assert.equal(parseRate(null), null);
});

test("per person: calls and cost by user, and one user's spend today and this month in rupiah", () => {
  const rows = [
    row({ user: "dinda@udimpact.ai", feature: "chat", at: new Date("2026-11-25T02:00:00Z") }),
    row({ user: "dinda@udimpact.ai", feature: "chat", at: new Date("2026-11-03T02:00:00Z") }),
    row({ user: "dinda@udimpact.ai", feature: "chat", at: new Date("2026-10-30T02:00:00Z") }),
    row({ user: "sandy@udimpact.ai", feature: "chat", at: new Date("2026-11-25T02:00:00Z") }),
    row({ user: null }),
  ];
  const s = summarizeUsage(prices, rows);
  assert.deepEqual(s.byUser.map((u) => [u.key, u.calls]), [["dinda@udimpact.ai", 3], ["sandy@udimpact.ai", 1]]);
  const one = 0.0003 + 0.0006;   // 1000 in × 0.30 + 500 out × 1.20, per million
  const sp = userSpend(prices, rows, "dinda@udimpact.ai", new Date("2026-11-25T09:00:00Z"));
  assert.ok(Math.abs(sp.todayUsd - one) < 1e-12);
  assert.ok(Math.abs(sp.monthUsd - 2 * one) < 1e-12);
  assert.equal(sp.unpriced, false);
});
