import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVE, bucketOf, memberName, picMatch, weekOf } from "./week";

test("the week runs Monday to Sunday", () => {
  assert.deepEqual(weekOf("2026-11-25"), { start: "2026-11-23", end: "2026-11-29" });   // a Wednesday
  assert.deepEqual(weekOf("2026-11-23"), { start: "2026-11-23", end: "2026-11-29" });   // Monday
  assert.deepEqual(weekOf("2026-11-29"), { start: "2026-11-23", end: "2026-11-29" });   // Sunday
  assert.deepEqual(weekOf("2027-01-01"), { start: "2026-12-28", end: "2027-01-03" });   // across the year
});

test("a lead to contact: late, this week, later or not scheduled; closed leads never", () => {
  const today = "2026-11-25";
  assert.equal(bucketOf({ statusId: "prospect", followUpOn: "2026-11-24" }, today), "late");
  assert.equal(bucketOf({ statusId: "meeting", followUpOn: "2026-11-25" }, today), "week");
  assert.equal(bucketOf({ statusId: "contacted", followUpOn: "2026-11-29" }, today), "week");
  assert.equal(bucketOf({ statusId: "proposal", followUpOn: "2026-11-30" }, today), "later");
  assert.equal(bucketOf({ statusId: "prospect", followUpOn: null }, today), "unscheduled");
  assert.equal(bucketOf({ statusId: "won", followUpOn: "2026-11-24" }, today), null);
  assert.equal(bucketOf({ statusId: "drop", followUpOn: null }, today), null);
  assert.deepEqual([...ACTIVE], ["prospect", "contacted", "meeting", "proposal", "nurture"]);
});

const members = ["sandy@udimpact.ai", "dinda@udimpact.ai", "kusuma@udimpact.ai"];

test("a PIC from the sheet becomes a member: by e-mail, else by first name", () => {
  assert.equal(picMatch("Dinda Hervi", "dinda@udimpact.ai", members), "dinda@udimpact.ai");
  assert.equal(picMatch("Dinda Hervi", "", members), "dinda@udimpact.ai");
  assert.equal(picMatch(" kusuma ", "", members), "kusuma@udimpact.ai");
  assert.equal(picMatch("Rani", "", members), "");                                    // not a member: stays as text
  assert.equal(picMatch("Dinda", "", [...members, "dinda.p@udimpact.ai"]), "dinda@udimpact.ai");  // exact local part wins
  assert.equal(picMatch("Ayu", "", ["ayu.a@udimpact.ai", "ayu.b@udimpact.ai"]), "");    // two candidates: no guess
});

test("a member's name from the e-mail", () => {
  assert.equal(memberName("dinda@udimpact.ai"), "Dinda");
  assert.equal(memberName("sandy.wicaksono@udimpact.ai"), "Sandy Wicaksono");
});

test("follow-ups keep to Monday to Friday unless the weekend is on; a busy weekend day still shows", async () => {
  const { planDay, stripDays, parseWeekends } = await import("./week");
  assert.equal(planDay("2027-01-02", false), "2027-01-04");   // Saturday
  assert.equal(planDay("2027-01-03", false), "2027-01-04");   // Sunday
  assert.equal(planDay("2027-01-01", false), "2027-01-01");   // Friday
  assert.equal(planDay("2027-01-02", true), "2027-01-02");
  const mon = "2026-12-28";
  assert.equal(stripDays(mon, false, {}).length, 5);
  assert.equal(stripDays(mon, true, {}).length, 7);
  assert.deepEqual(stripDays(mon, false, { "2027-01-02": 1 }).slice(-1), ["2027-01-02"]);
  assert.deepEqual(stripDays("2027-01-03", false, {}).slice(-1), ["2027-01-03"]);   // today, a Sunday
  assert.equal(parseWeekends(null), false);
});
