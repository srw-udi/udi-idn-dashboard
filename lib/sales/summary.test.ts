import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMoney, parseStatus, type Deal } from "./parse";
import { byCount, summarize } from "./summary";

const deal = (status: string, extra: Partial<Deal> = {}): Deal => ({
  row: 4, org: "X", segment: "", pic: null, status: parseStatus(status),
  contact: { name: "", role: "", email: "", wa: "" }, fields: {}, links: [], money: null, ...extra,
});

test("a pipeline counts open, won and dropped deals; no status counts as open work", () => {
  const s = summarize([deal("00_Prospect"), deal("02_SQL (meeting)"), deal("Won"), deal("03_Drop"), deal("")]);
  assert.deepEqual(s.totals, { all: 5, open: 3, won: 1, dropped: 1 });
});

test("statuses are listed in sheet order: NN_ first by number, then other open ones, won, dropped, none", () => {
  const s = summarize([deal("Won"), deal("03_Drop"), deal("02_SQL (meeting)"), deal("Waiting"), deal("00_Prospect"), deal(""), deal("02_sql  (Meeting)")]);
  assert.deepEqual(s.statuses.map((x) => [x.label, x.count]), [
    ["00_Prospect", 1], ["02_SQL (meeting)", 2], ["Waiting", 1], ["Won", 1], ["03_Drop", 1], ["", 1],
  ]);
});

test("money adds up per currency, apart for open and won; dropped deals do not count", () => {
  const m = (t: string) => ({ money: parseMoney(t) });
  const s = summarize([deal("02_opportunity", m("$75,000")), deal("00_Prospect", m("$25,000")), deal("Won", m("Rp 1.000.000")), deal("05_Drop", m("$1,000,000"))]);
  assert.deepEqual(s.money, [{ currency: "USD", open: 100000, won: 0 }, { currency: "IDR", open: 0, won: 1000000 }]);
});

test("counts by segment and PIC, biggest first, empty last", () => {
  const p = (name: string) => ({ pic: name ? { name, email: "" } : null });
  const deals = [deal("00_Prospect", p("Dinda")), deal("00_Prospect", p("Kusuma")), deal("Won", p("Dinda")), deal("", p(""))];
  assert.deepEqual(byCount(deals, (d) => d.pic?.name ?? ""), [{ label: "Dinda", count: 2 }, { label: "Kusuma", count: 1 }, { label: "", count: 1 }]);
});
