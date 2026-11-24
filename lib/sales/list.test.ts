import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE, listHref, pageItems, parseListQuery, summaryFromGroups } from "./list";

test("the list query from the URL: unknown values fall back, the page is at least 1", () => {
  assert.deepEqual(parseListQuery({}), { pipeline: "clients", q: "", status: "", sort: "complete", page: 1, archived: false, view: "pool" });   // most complete first by default
  assert.deepEqual(parseListQuery({ p: "rfps", q: "  Bank   Contoh ", status: "won", sort: "recent", page: "3", archived: "1" }),
    { pipeline: "rfps", q: "Bank Contoh", status: "won", sort: "recent", page: 3, archived: true, view: "pool" });
  assert.equal(parseListQuery({ sort: "org" }).sort, "org");
  assert.deepEqual(parseListQuery({ p: "x", status: "nope", sort: "?", page: "-2" }), parseListQuery({}));
  assert.equal(parseListQuery({ page: "abc" }).page, 1);
  assert.equal(parseListQuery({ q: "x".repeat(300) }).q.length, 100);         // long input is cut, not sent whole to the database
  assert.equal(parseListQuery({ q: ["a", "b"] }).q, "a");                     // repeated params: the first
});

test("links keep the other filters and leave defaults out", () => {
  const q = parseListQuery({ p: "partners", q: "umn", status: "drop" });
  assert.equal(listHref(q, { page: 2 }), "?p=partners&q=umn&status=drop&page=2");
  assert.equal(listHref(q, { q: "", status: "", page: 1 }), "?p=partners");
  assert.equal(listHref(parseListQuery({}), {}), "?");
});

test("page numbers: first, last and two around the current one, with gaps", () => {
  assert.deepEqual(pageItems(1, 1), [1]);
  assert.deepEqual(pageItems(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pageItems(6, 12), [1, "…", 4, 5, 6, 7, 8, "…", 12]);
  assert.deepEqual(pageItems(1, 12), [1, 2, 3, "…", 12]);
  assert.deepEqual(pageItems(12, 12), [1, "…", 10, 11, 12]);
  assert.equal(PAGE_SIZE, 25);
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
  assert.equal(listHref(parseListQuery({ sort: "org" }), {}), "?sort=org");
  assert.equal(parseListQuery({ sort: "incomplete" }).sort, "incomplete");
});

test("the view: the internal pool by default, or the Global report", () => {
  assert.equal(parseListQuery({}).view, "pool");
  assert.equal(parseListQuery({ view: "global" }).view, "global");
  assert.equal(parseListQuery({ view: "x" }).view, "pool");
  assert.equal(listHref(parseListQuery({ view: "global", page: "2" }), {}), "?view=global&page=2");
  assert.equal(listHref(parseListQuery({ view: "global" }), { view: "pool" }), "?");
});
