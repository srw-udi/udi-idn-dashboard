// OpenAI-compatible streaming (server-sent events) from the provider.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSse } from "./stream";

test("complete events are read; a cut line waits for the next chunk; [DONE] and junk are skipped", () => {
  const a = readSse('data: {"choices":[{"delta":{"content":"Hal"}}]}\n\ndata: {"choices":[{"delta":{"content":"o"}}]}\n\ndata: {"choi');
  assert.deepEqual(a.deltas, ["Hal", "o"]);
  assert.equal(a.rest, 'data: {"choi');
  const b = readSse(a.rest + 'ces":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\ndata: [DONE]\n\n: keep-alive\n\n');
  assert.deepEqual(b.deltas, []);
  assert.equal(b.finish, "stop");
  assert.deepEqual(b.usage, { prompt: 10, cached: 0, completion: 4, reasoning: 0 });
  assert.equal(b.rest, "");
});
