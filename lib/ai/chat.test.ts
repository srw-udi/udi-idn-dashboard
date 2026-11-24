// Which AI provider the suggestions use, and what counts as a usable reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aiConfig, parseChatJson } from "./chat";

test("AI_BASE_URL, AI_MODEL and AI_API_KEY pick an OpenAI-compatible provider (e.g. Netra)", () => {
  assert.deepEqual(aiConfig({ AI_BASE_URL: "https://api.netra.sh/v1/", AI_MODEL: "deepseek-chat", AI_API_KEY: "sk_live_x" }), {
    baseUrl: "https://api.netra.sh/v1", models: ["deepseek-chat"], key: "sk_live_x",
  });
  assert.deepEqual(aiConfig({ AI_BASE_URL: "https://api.netra.sh/v1", AI_MODEL: "a", AI_FALLBACK_MODEL: "b", AI_API_KEY: "k" })?.models, ["a", "b"]);
});

test("no key, or a base URL without a model, means no AI", () => {
  assert.equal(aiConfig({}), null);
  assert.equal(aiConfig({ GEMINI_API_KEY: "g" }), null);   // Netra only: the LMS's Gemini key is not used
  assert.equal(aiConfig({ AI_BASE_URL: "https://api.netra.sh/v1", AI_API_KEY: "k" }), null);
  assert.equal(aiConfig({ AI_BASE_URL: "https://api.netra.sh/v1", AI_MODEL: "m" }), null);
});

const reply = (content: string, finish_reason: string | null = "stop") => ({ choices: [{ message: { content }, finish_reason }] });

test("a finished reply's JSON, with or without a code fence", () => {
  assert.deepEqual(parseChatJson(reply('{"a":1}')), { a: 1 });
  assert.deepEqual(parseChatJson(reply('```json\n{"a":1}\n```')), { a: 1 });
});

test("a reply cut off at the token limit, empty or not JSON is not trusted", () => {
  assert.equal(parseChatJson(reply('{"a":1}', "length")), null);
  assert.equal(parseChatJson(reply("")), null);
  assert.equal(parseChatJson(reply("Sure! Here you go")), null);
  assert.equal(parseChatJson({ error: { message: "rate limited" } }), null);
  assert.equal(parseChatJson(null), null);
});
