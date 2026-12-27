import { test } from "node:test";
import assert from "node:assert/strict";
import { contactKeys, contactsFromDeals, parseContactForm, parseFollowUp, type DealContact } from "./contacts";

const MEMBERS = ["dinda@udimpact.ai", "kusuma@udimpact.ai"];
const deal = (d: Partial<DealContact>): DealContact => ({
  pipeline: "clients", org: "UNDP", picEmail: "", contactName: "", contactRole: "", contactDept: "", contactEmail: "", contactWa: "", ...d,
});

test("a contact needs a name, a known kind, and an owner who is a member", () => {
  const ok = parseContactForm({ name: "  Ana  Putri ", org: "UNDP", kind: "non_revenue", owner: "Dinda@udimpact.ai", email: "ana@undp.org" }, MEMBERS);
  assert.ok(ok.ok);
  assert.deepEqual(ok.contact, { name: "Ana Putri", org: "UNDP", role: "", dept: "", email: "ana@undp.org", wa: "", kind: "non_revenue", ownerEmail: "dinda@udimpact.ai" });
  assert.deepEqual(parseContactForm({ name: "", kind: "x", owner: "a@b.c", email: "nope" }, MEMBERS), { ok: false, errors: ["name", "kind", "owner", "email"] });
});

test("a contact may have no owner yet", () => {
  const r = parseContactForm({ name: "Ana", kind: "revenue", owner: "" }, MEMBERS);
  assert.ok(r.ok && r.contact.ownerEmail === "");
});

test("a follow-up is a comment, a next date, or both; never a date in the past", () => {
  assert.deepEqual(parseFollowUp({ text: " Project postponed to Q2 ", nextOn: "2027-04-01" }, "2026-12-28"), { ok: true, text: "Project postponed to Q2", nextOn: "2027-04-01" });
  assert.deepEqual(parseFollowUp({ text: "Done", nextOn: "" }, "2026-12-28"), { ok: true, text: "Done", nextOn: null });
  assert.deepEqual(parseFollowUp({ text: "", nextOn: "2026-12-28" }, "2026-12-28"), { ok: true, text: "", nextOn: "2026-12-28" });
  assert.deepEqual(parseFollowUp({ text: " ", nextOn: "" }, "2026-12-28"), { ok: false, error: "empty" });
  assert.deepEqual(parseFollowUp({ text: "x", nextOn: "2026-12-27" }, "2026-12-28"), { ok: false, error: "date" });
  assert.deepEqual(parseFollowUp({ text: "x", nextOn: "soon" }, "2026-12-28"), { ok: false, error: "date" });
  assert.deepEqual(parseFollowUp({ text: "x", nextOn: "2027-02-31" }, "2026-12-28"), { ok: false, error: "date" });
});

test("contacts are taken from leads once: same e-mail, same number, or same name at the same organization", () => {
  const { contacts } = contactsFromDeals([
    deal({ contactName: "Ana", contactEmail: "ana@undp.org", picEmail: "dinda@udimpact.ai" }),
    deal({ org: "UNDP Indonesia", contactName: "Ana P.", contactEmail: "ANA@undp.org" }),
    deal({ contactName: "Budi", contactWa: "0812-3456-7890", pipeline: "partners" }),
    deal({ org: "Other", contactName: "Pak Budi", contactWa: "+62 812 3456 7890" }),
    deal({ contactName: "Citra" }),
    deal({ org: "undp", contactName: "citra" }),
    deal({ org: "Elsewhere", contactName: "Citra" }),
  ], [], MEMBERS);
  assert.deepEqual(contacts.map((c) => [c.name, c.org, c.kind, c.ownerEmail]), [
    ["Ana", "UNDP", "revenue", "dinda@udimpact.ai"],
    ["Budi", "UNDP", "non_revenue", ""],
    ["Citra", "UNDP", "revenue", ""],
    ["Citra", "Elsewhere", "revenue", ""],
  ]);
});

test("leads without a contact are skipped, contacts already kept are not added again, a PIC who is no member owns nothing", () => {
  const existing = [{ name: "Ana", org: "UNDP", email: "ana@undp.org", wa: "" }];
  const { contacts } = contactsFromDeals([
    deal({}),
    deal({ contactRole: "Director" }),
    deal({ contactName: "Ana", contactEmail: "ana@undp.org" }),
    deal({ contactEmail: "info@x.org", picEmail: "gone@udimpact.ai" }),
  ], existing, MEMBERS);
  assert.deepEqual(contacts.map((c) => [c.name, c.ownerEmail]), [["info@x.org", ""]]);   // no name: the address stands in
});

test("a short number is not a key: it would merge strangers", () => {
  assert.deepEqual(contactKeys({ name: "A", org: "B", email: "", wa: "123" }), ["n:a|b"]);
});

test("quick dates are working days: a weekend moves to Monday, and no two buttons give the same day", async () => {
  const { quickDates } = await import("./contacts");
  // Monday 28 Dec 2026
  assert.deepEqual(quickDates("2026-12-28"), [["tomorrow", "2026-12-29"], ["days3", "2026-12-31"], ["week", "2027-01-04"], ["weeks2", "2027-01-11"], ["month", "2027-01-28"]]);
  // Friday 1 Jan 2027: tomorrow and in 3 days are both Monday
  assert.deepEqual(quickDates("2027-01-01").slice(0, 2), [["tomorrow", "2027-01-04"], ["week", "2027-01-08"]]);
  // the end of January goes to the end of February, not into March
  assert.equal(quickDates("2027-01-29").at(-1)![1], "2027-03-01");   // 28 Feb is a Sunday
});

test("the agenda groups: late, a day of this week, later, no date", async () => {
  const { agendaGroup, isDue } = await import("./contacts");
  const today = "2026-12-30";   // Wednesday; the week ends 3 Jan
  assert.equal(agendaGroup("2026-12-29", today), "late");
  assert.equal(agendaGroup("2026-12-30", today), "2026-12-30");
  assert.equal(agendaGroup("2027-01-03", today), "2027-01-03");
  assert.equal(agendaGroup("2027-01-04", today), "later");
  assert.equal(agendaGroup(null, today), "nodate");
  for (const v of ["late", "week", "later", "nodate", "noowner", "2026-12-30"]) assert.ok(isDue(v));
  for (const v of ["", "x", "2026-1-1", "2026-12-30'"]) assert.ok(!isDue(v));
});

test("a weekend date picked for the next follow-up moves to Monday when the weekend is off", () => {
  assert.deepEqual(parseFollowUp({ text: "x", nextOn: "2027-01-02" }, "2026-12-28", false), { ok: true, text: "x", nextOn: "2027-01-04" });
  assert.deepEqual(parseFollowUp({ text: "x", nextOn: "2027-01-02" }, "2026-12-28", true), { ok: true, text: "x", nextOn: "2027-01-02" });
});
