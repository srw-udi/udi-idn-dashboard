// The follow-up events, without network: what to do with the event, its body,
// and the requests sent (fetch is a stub).
import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarConfig, eventBody, eventIdFor, planEvent, pushEvent } from "./calendar";

const cfg = { clientId: "id", clientSecret: "secret", refreshToken: "rt" };

test("the calendar is on only with all three values", () => {
  assert.equal(calendarConfig({}), null);
  assert.equal(calendarConfig({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "secret" }), null);
  assert.deepEqual(calendarConfig({ AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "secret", GOOGLE_CALENDAR_REFRESH_TOKEN: " rt " }), cfg);
});

test("an event is made for a contact with an owner and a date, moved while ahead, kept once past", () => {
  const today = "2026-12-28";
  assert.equal(planEvent({ want: "2027-01-04", eventId: "", eventOn: null }, today), "create");
  assert.equal(planEvent({ want: "2027-01-04", eventId: "e1", eventOn: "2026-12-30" }, today), "update");
  assert.equal(planEvent({ want: "2027-01-04", eventId: "e1", eventOn: "2027-01-04" }, today), "update");   // the owner or the leader may differ
  assert.equal(planEvent({ want: "2027-01-04", eventId: "e1", eventOn: "2026-12-20" }, today), "create");   // the old one stays as history
  assert.equal(planEvent({ want: "2026-12-20", eventId: "e1", eventOn: "2026-12-20" }, today), "none");     // late: nothing to move
  assert.equal(planEvent({ want: "2026-12-20", eventId: "", eventOn: null }, today), "none");
  assert.equal(planEvent({ want: null, eventId: "e1", eventOn: "2026-12-30" }, today), "delete");
  assert.equal(planEvent({ want: null, eventId: "e1", eventOn: "2026-12-20" }, today), "none");
  assert.equal(planEvent({ want: null, eventId: "", eventOn: null }, today), "none");
});

test("the event invites the owner and the leader, once each, at 09:00 WIB, without the client's e-mail or number", () => {
  const input = { name: "Ana", org: "UNDP", ownerEmail: "dinda@udimpact.ai", leaderEmail: "sandy@udimpact.ai", on: "2027-01-04", note: "Postponed to Q2", url: "https://x/sales/contacts/1" };
  const b = eventBody(input);
  assert.equal(b.summary, "Follow-up: Ana (UNDP)");
  assert.deepEqual(b.start, { dateTime: "2027-01-04T09:00:00", timeZone: "Asia/Jakarta" });
  assert.deepEqual(b.end, { dateTime: "2027-01-04T09:15:00", timeZone: "Asia/Jakarta" });
  assert.deepEqual(b.attendees, [{ email: "dinda@udimpact.ai" }, { email: "sandy@udimpact.ai" }]);
  assert.equal(b.description, "Postponed to Q2\n\nhttps://x/sales/contacts/1");
  assert.deepEqual(eventBody({ ...input, leaderEmail: "dinda@udimpact.ai" }).attendees, [{ email: "dinda@udimpact.ai" }]);
  assert.deepEqual(eventBody({ ...input, leaderEmail: "" }).attendees, [{ email: "dinda@udimpact.ai" }]);
});

test("the event id is valid for Google and the same for the same contact and day", () => {
  const id = eventIdFor("cmabcxyz", "2027-01-04");
  assert.match(id, /^[a-v0-9]{5,1024}$/);
  assert.equal(id, eventIdFor("cmabcxyz", "2027-01-04"));
  assert.notEqual(id, eventIdFor("cmabcxyz", "2027-01-05"));
});

type Call = { method: string; url: string; body: unknown };
function stub(statuses: number[]) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("oauth2.googleapis.com")) return Response.json({ access_token: "at", expires_in: 3600 });
    calls.push({ method: init?.method ?? "GET", url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    const s = statuses.shift() ?? 200;
    return new Response(s === 204 ? null : "{}", { status: s });
  }) as typeof fetch;
  return { f, calls };
}
const body = eventBody({ name: "Ana", org: "", ownerEmail: "dinda@udimpact.ai", leaderEmail: "", on: "2027-01-04", note: "", url: "u" });

test("a create that already happened becomes an update; an update of a missing event becomes a create", async () => {
  const a = stub([409, 200]);
  assert.equal(await pushEvent(cfg, { action: "create", eventId: "abc12", body }, a.f), "abc12");
  assert.deepEqual(a.calls.map((c) => c.method), ["POST", "PATCH"]);
  assert.ok(a.calls.every((c) => c.url.includes("sendUpdates=all")));

  const b = stub([404, 200]);
  assert.equal(await pushEvent(cfg, { action: "update", eventId: "abc12", body }, b.f), "abc12");
  assert.deepEqual(b.calls.map((c) => c.method), ["PATCH", "POST"]);
});

test("deleting an event that is gone is fine; any other refusal is an error", async () => {
  assert.equal(await pushEvent(cfg, { action: "delete", eventId: "abc12" }, stub([410]).f), "");
  await assert.rejects(pushEvent(cfg, { action: "create", eventId: "abc12", body }, stub([403]).f), /403/);
  await assert.rejects(pushEvent(cfg, { action: "delete", eventId: "abc12" }, stub([500]).f), /500/);
});
