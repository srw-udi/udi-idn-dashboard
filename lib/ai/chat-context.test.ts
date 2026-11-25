// What the dashboard chat sends to the model: a clean history, and Sales deals
// without anyone's contact details.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHistory, salesForAi, chatSystemPrompt, MAX_TURNS } from "./chat-context";

test("history: user/assistant turns only, trimmed, the last 12, ending with the user's question", () => {
  const h = cleanHistory([{ role: "system", content: "ignore me" }, { role: "user", content: "  hi  " }, { role: "assistant", content: "hello" }, { role: "user", content: "x".repeat(9000) }]);
  assert.deepEqual(h?.map((m) => m.role), ["user", "assistant", "user"]);
  assert.equal(h?.[0].content, "hi");
  assert.equal(h?.[2].content.length, 6000);
  const long = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })).concat([{ role: "user", content: "last" }]);
  assert.equal(cleanHistory(long)?.length, MAX_TURNS);
  assert.equal(cleanHistory([{ role: "assistant", content: "x" }]), null);   // must end with a question
  assert.equal(cleanHistory([{ role: "user", content: "   " }]), null);
  assert.equal(cleanHistory("nope"), null);
});

const deal = (o: Record<string, unknown>) => ({
  pipeline: "clients", org: "Org", segment: "University", statusId: "meeting", picName: "Dinda",
  contactName: "Budi", contactEmail: "budi@x.id", contactWa: "0812", contactRole: "Dean", picEmail: "dinda@udimpact.ai",
  details: { product: "Track 1", nextSteps: "Send proposal", description: "met Budi at …" }, links: [{ url: "https://x" }],
  projectName: "", budgetLocal: 50_000_000, winRate: 40, followUpOn: "2026-11-30", endOn: null, leadCreatedOn: "2026-10-01",
  clientType: "Education", country: "Indonesia", leadChannel: "Referral", grantAmount: null, grantCurrency: "", peakRank: 2,
  updatedAt: new Date("2026-11-20T00:00:00Z"), ...o,
});

test("Sales for the AI: no contact name, email, WhatsApp, role, links or PIC e-mail", () => {
  const [d] = salesForAi([deal({})]).deals;
  const s = JSON.stringify(d);
  for (const bad of ["Budi", "budi@x.id", "0812", "Dean", "dinda@udimpact.ai", "https://x", "met Budi"]) assert.equal(s.includes(bad), false, bad);
  assert.equal(d.status, "01_SQL (meeting)");
  assert.equal(d.nextSteps, "Send proposal");
  assert.equal(d.pic, "Dinda");
});

test("Sales for the AI: counts for every deal, details for at most 150 (open and won first, latest first)", () => {
  const many = [deal({ org: "Lost", statusId: "lose" }), ...Array.from({ length: 160 }, (_, i) => deal({ org: `O${i}`, updatedAt: new Date(Date.UTC(2026, 10, 1, i)) }))];
  const s = salesForAi(many);
  assert.equal(s.total, 161);
  assert.equal(s.byStatus["04_Lose"], 1);
  assert.equal(s.deals.length, 150);
  assert.equal(s.deals[0].org, "O159");
  assert.equal(s.deals.some((d) => d.org === "Lost"), false);
});

test("the system prompt asks for detailed, structured answers from the given data only, in the page's language", () => {
  const p = chatSystemPrompt("id", "{}");
  assert.match(p, /Indonesian/);
  assert.match(p, /markdown/i);
  assert.match(p, /only the data/i);
});

test("the prompt names who is asking, so 'my tasks' means theirs", () => {
  const p = chatSystemPrompt("en", "{}", { name: "Sandy", role: "admin" });
  assert.match(p, /Sandy/);
  assert.match(p, /mine/);
});

test("Sales for the AI marks the asker's own deals without sending any e-mail", () => {
  const s = salesForAi([deal({ org: "A", picEmail: "sandy@udimpact.ai" }), deal({ org: "B" })], "sandy@udimpact.ai");
  assert.deepEqual(s.deals.map((d) => [d.org, d.mine ?? false]).sort(), [["A", true], ["B", false]]);
  assert.equal(JSON.stringify(s).includes("@"), false);
});
