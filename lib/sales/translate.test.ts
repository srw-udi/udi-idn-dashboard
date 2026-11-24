// The tab-name translation through the dashboard's AI provider (lib/ai/chat.ts),
// with fetch stubbed: no network, no key.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { canTranslate, translateTabName } from "./translate";

const realFetch = globalThis.fetch;
const env = { ...process.env };
afterEach(() => { globalThis.fetch = realFetch; process.env = { ...env }; });

const setProvider = () => Object.assign(process.env, { AI_BASE_URL: "https://ai.example/v1/", AI_MODEL: "model-a", AI_API_KEY: "k" });
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status: 200 });
const context = { en: "Paid & strategic clients", id: "Klien berbayar & strategis", ko: "유료·전략 고객" };

test("without AI_BASE_URL, AI_MODEL and AI_API_KEY the button is off", () => {
  delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.AI_API_KEY;
  assert.equal(canTranslate(), false);
  setProvider();
  assert.equal(canTranslate(), true);
});

test("asks the provider's chat completions and returns the three names, the typed one unchanged", async () => {
  setProvider();
  const calls: { url: string; body: { model: string; messages: { content: string }[] } }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return reply('{"en":"Key accounts","id":"Klien utama","ko":"주요 고객"}');
  }) as typeof fetch;
  const names = await translateTabName("Klien besar", "id", context);
  assert.deepEqual(names, { en: "Key accounts", id: "Klien besar", ko: "주요 고객" });
  assert.equal(calls[0].url, "https://ai.example/v1/chat/completions");
  assert.equal(calls[0].body.model, "model-a");
  assert.match(calls[0].body.messages[1].content, /Indonesian: "Klien besar"/);
});

test("a reply without all three languages is an error, not a half-translated tab", async () => {
  setProvider();
  globalThis.fetch = (async () => reply('{"en":"Key accounts"}')) as typeof fetch;
  await assert.rejects(translateTabName("Klien besar", "id", context), /no usable/);
});
