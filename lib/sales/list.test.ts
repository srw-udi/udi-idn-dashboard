import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE, PER_PAGE, listHref, pageItems, parseListQuery, summaryFromGroups } from "./list";

test("the list query from the URL: unknown values fall back, the page is at least 1", () => {
  assert.deepEqual(parseListQuery({}), { pipeline: "all", q: "", status: "", sort: "deadline", page: 1, archived: false, view: "followups", mine: false, per: 10, gsort: "budget", period: "year", kind: "", due: "", miss: false, deadline: "" });   // every list, the longest overdue first
  assert.deepEqual(parseListQuery({ p: "rfps", q: "  Bank   Contoh ", status: "won", sort: "recent", page: "3", archived: "1" }),
    { pipeline: "rfps", q: "Bank Contoh", status: "won", sort: "recent", page: 3, archived: true, view: "followups", mine: false, per: 10, gsort: "budget", period: "year", kind: "", due: "", miss: false, deadline: "" });
  assert.equal(parseListQuery({ sort: "org" }).sort, "org");
  assert.deepEqual(parseListQuery({ p: "x", status: "nope", sort: "?", page: "-2" }), parseListQuery({}));
  assert.equal(parseListQuery({ page: "abc" }).page, 1);
  assert.equal(parseListQuery({ q: "x".repeat(300) }).q.length, 100);         // long input is cut, not sent whole to the database
  assert.equal(parseListQuery({ q: ["a", "b"] }).q, "a");                     // repeated params: the first
});

test("links keep the other filters and leave defaults out", () => {
  const q = parseListQuery({ p: "partners", q: "umn", status: "drop" });
  assert.equal(listHref(q, { page: 2 }), "?view=followups&p=partners&q=umn&status=drop&page=2");
  assert.equal(listHref(q, { q: "", status: "", page: 1 }), "?view=followups&p=partners");
  assert.equal(listHref(parseListQuery({}), {}), "?view=followups");   // the view is always named: /sales alone opens the first tab
});

test("page numbers: first, last and two around the current one, with gaps", () => {
  assert.deepEqual(pageItems(1, 1), [1]);
  assert.deepEqual(pageItems(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageItems(6, 12), [1, "…", 4, 5, 6, 7, 8, "…", 12]);
  assert.deepEqual(pageItems(1, 12), [1, 2, 3, "…", 12]);
  assert.deepEqual(pageItems(12, 12), [1, "…", 10, 11, 12]);
  assert.equal(PAGE_SIZE, 10);   // the default; 25 on request
});

test("the cards come from grouped counts, not from every row", () => {
  const s = summaryFromGroups(
    [{ statusId: "prospect", n: 10 }, { statusId: "won", n: 3 }, { statusId: "drop", n: 2 }, { statusId: "meeting", n: 4 }],
    [{ statusId: "proposal", currency: "USD", sum: 75000 }, { statusId: "won", currency: "USD", sum: 20000 }, { statusId: "drop", currency: "USD", sum: 1e6 }, { statusId: "prospect", currency: "IDR", sum: 1.5e9 }],
  );
  assert.deepEqual(s.totals, { all: 19, open: 14, won: 3, dropped: 2 });
  assert.deepEqual(s.statuses.map((x) => [x.key, x.count]), [["prospect", 10], ["meeting", 4], ["won", 3], ["drop", 2]]);
  assert.deepEqual(s.money, [{ currency: "USD", open: 75000, won: 20000 }, { currency: "IDR", open: 1.5e9, won: 0 }]);
});

test("the completeness orders are accepted from the URL", () => {
  assert.equal(listHref(parseListQuery({ sort: "org" }), {}), "?view=followups&sort=org");
  assert.equal(parseListQuery({ sort: "incomplete" }).sort, "incomplete");
});

test("the view: this week's contacts by default; the plan, a pipeline or the Global report", () => {
  assert.equal(parseListQuery({}).view, "followups");
  for (const v of ["plan", "pool", "global"]) assert.equal(parseListQuery({ view: v }).view, v);
  assert.equal(parseListQuery({ view: "x" }).view, "followups");
  assert.equal(listHref(parseListQuery({ view: "global", page: "2" }), {}), "?view=global&page=2");
  assert.equal(listHref(parseListQuery({ view: "global" }), { view: "followups" }), "?view=followups");
  assert.equal(listHref(parseListQuery({}), { view: "pool", pipeline: "partners" }), "?view=pool&p=partners");
  assert.equal(parseListQuery({ mine: "1" }).mine, true);
  assert.equal(listHref(parseListQuery({ mine: "1" }), {}), "?view=followups&mine=1");
});

test("page size: 10 by default, or 25; anything else falls back", () => {
  assert.equal(parseListQuery({}).per, 10);
  assert.equal(parseListQuery({ per: "25" }).per, 25);
  assert.equal(parseListQuery({ per: "1000" }).per, 10);
  assert.equal(listHref(parseListQuery({ per: "25" }), { page: 2 }), "?view=followups&per=25&page=2");
  assert.deepEqual([...PER_PAGE], [10, 25]);
});

test("the Global report's order: leads with an amount first by default, or soonest follow-up", () => {
  assert.equal(parseListQuery({}).gsort, "budget");
  assert.equal(parseListQuery({ gsort: "followup" }).gsort, "followup");
  assert.equal(parseListQuery({ gsort: "x" }).gsort, "budget");
  assert.equal(listHref(parseListQuery({ view: "global", gsort: "followup" }), {}), "?view=global&gsort=followup");
});

test("the HQ report's period: the targets' year by default, or this week or month", () => {
  assert.equal(parseListQuery({}).period, "year");
  assert.equal(parseListQuery({ period: "week" }).period, "week");
  assert.equal(parseListQuery({ period: "x" }).period, "year");
  assert.equal(listHref(parseListQuery({ view: "global", period: "month" }), {}), "?view=global&period=month");
});
