import { test } from "node:test";
import assert from "node:assert/strict";
import { autoTrack, contactTracks, listOf, tracksOf, type TrackLead } from "./track";

const lead = (o: Partial<TrackLead>): TrackLead => ({ id: "a", org: "UNDP", track: "", leadType: "", global: false, potential: false, ...o });

test("Sales = global-led with a potential revenue, or global-led of the type sales", () => {
  assert.equal(autoTrack(lead({ global: true, potential: true })), "sales");
  assert.equal(autoTrack(lead({ global: true, leadType: "sales" })), "sales");
  assert.equal(autoTrack(lead({ global: true, potential: true, leadType: "partnership" })), "sales");
});

test("everything else is Non-Sales, Indonesia-led leads always", () => {
  assert.equal(autoTrack(lead({ global: true })), "non_sales");
  assert.equal(autoTrack(lead({ global: true, leadType: "partnership" })), "non_sales");
  assert.equal(autoTrack(lead({ potential: true, leadType: "sales" })), "non_sales");
  assert.equal(autoTrack(lead({})), "non_sales");
});

test("a choice by hand wins over the rule, both ways, also after the data changes", () => {
  assert.equal(tracksOf([lead({ track: "sales" })]).get("a"), "sales");
  assert.equal(tracksOf([lead({ track: "non_sales", global: true, potential: true })]).get("a"), "non_sales");
  assert.equal(tracksOf([lead({ track: "sales", global: true, potential: false })]).get("a"), "sales");
  assert.equal(tracksOf([lead({ track: "nonsense" })]).get("a"), "non_sales");   // unknown value = automatic
});

test("the leads of one company are always on one track", () => {
  const m = tracksOf([lead({ id: "a", global: true, potential: true }), lead({ id: "b", org: " undp " }), lead({ id: "c", org: "UNICEF" })]);
  assert.deepEqual([...m], [["a", "sales"], ["b", "sales"], ["c", "non_sales"]]);
});

test("a choice by hand covers a lead of the company added later", () => {
  const m = tracksOf([lead({ id: "a", track: "non_sales" }), lead({ id: "new", global: true, potential: true })]);
  assert.deepEqual([...m.values()], ["non_sales", "non_sales"]);
  assert.deepEqual([...tracksOf([lead({ id: "a", track: "non_sales" }), lead({ id: "b", track: "sales" })]).values()], ["sales", "sales"]);
});

test("every lead is on exactly one track", () => {
  const leads = Array.from({ length: 40 }, (_, i) => lead({ id: `l${i}`, org: `O${i % 9}`, global: i % 2 === 0, potential: i % 3 === 0, track: i % 11 === 0 ? "sales" : "" }));
  const m = tracksOf(leads);
  assert.equal(m.size, 40);
  assert.ok([...m.values()].every((t) => t === "sales" || t === "non_sales"));
});

test("a contact follows its company; without an account, its own type", () => {
  const leads = [lead({ id: "a", track: "sales" }), lead({ id: "b", org: "UNICEF" })];
  const m = contactTracks([
    { id: "1", org: "undp", kind: "non_revenue" }, { id: "2", org: "UNICEF", kind: "revenue" },
    { id: "3", org: "", kind: "revenue" }, { id: "4", org: "Elsewhere", kind: "non_revenue" },
  ], leads);
  assert.deepEqual([...m.values()], ["sales", "non_sales", "sales", "non_sales"]);
});

test("a form only leads back to one of the two lists", () => {
  assert.equal(listOf("/sales?view=pool&p=rfps"), "/sales?view=pool&p=rfps");
  assert.equal(listOf("/non-sales?view=plan"), "/non-sales?view=plan");
  assert.equal(listOf("/non-sales"), "/non-sales");
  for (const bad of ["//evil.example", "https://evil.example", "/salesforce", "/sales/x", "/\\evil", "", undefined]) assert.equal(listOf(bad), null);
});
