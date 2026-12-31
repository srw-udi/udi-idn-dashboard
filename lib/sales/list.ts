// lib/sales/list.ts — the Sales list: search, filter and page through deals
// from the URL, so only one page of rows is read from the database and the
// cards are counted there (GROUP BY). Pure.
import { PIPELINES, type Money, type PipelineKind } from "./parse";
import { STATUSES, isStatusId, type StatusId } from "./deals";
import { isDeadline, type Deadline } from "./deadline";
import type { Summary } from "./summary";
import { isContactKind, isDue, type ContactKind } from "./contacts";

/** Rows per page: the viewer picks 10 (default) or 25. */
export const PER_PAGE = [10, 25] as const;
export type PerPage = (typeof PER_PAGE)[number];
export const PAGE_SIZE: PerPage = 10;

/** The Global report: leads with an amount first (default), or soonest follow-up first. */
export const GLOBAL_SORTS = ["budget", "followup"] as const;
export type GlobalSort = (typeof GLOBAL_SORTS)[number];

/** The HQ report's period (Standard v0.4: weeks run Monday to Sunday). */
export const PERIODS = ["week", "month", "year"] as const;
export type PeriodKind = (typeof PERIODS)[number];
const MAX_Q = 100;

export const SORTS = ["deadline", "complete", "incomplete", "org", "recent"] as const;   // the first is the default
export type Sort = (typeof SORTS)[number];

/** home = the figures (the first page); followups = who to contact when; plan = members set dates and PICs; contacts = the directory (members only); pool = one pipeline; global = HQ report. */
export const VIEWS = ["home", "followups", "plan", "contacts", "pool", "global"] as const;
export type View = (typeof VIEWS)[number];

/** One pipeline on Accounts, or all of them (the default). */
export type ListKind = PipelineKind | "all";

export type ListQuery = { pipeline: ListKind; q: string; status: StatusId | ""; sort: Sort; page: number; archived: boolean; view: View; mine: boolean; per: PerPage; gsort: GlobalSort; period: PeriodKind; kind: ContactKind | ""; due: string; miss: boolean; deadline: Deadline };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseListQuery(sp: Params): ListQuery {
  const p = first(sp.p), status = first(sp.status), sort = first(sp.sort);
  const page = Math.floor(Number(first(sp.page)));
  return {
    pipeline: (PIPELINES as readonly string[]).includes(p) ? (p as PipelineKind) : "all",
    q: first(sp.q).replace(/\s+/g, " ").trim().slice(0, MAX_Q),
    status: isStatusId(status) ? status : "",
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as Sort) : "deadline",
    page: Number.isFinite(page) && page > 1 ? page : 1,
    archived: first(sp.archived) === "1",
    view: (VIEWS as readonly string[]).includes(first(sp.view)) ? (first(sp.view) as View) : "followups",
    mine: first(sp.mine) === "1",
    per: (PER_PAGE as readonly number[]).includes(Number(first(sp.per))) ? (Number(first(sp.per)) as PerPage) : PAGE_SIZE,
    gsort: first(sp.gsort) === "followup" ? "followup" : "budget",
    period: (PERIODS as readonly string[]).includes(first(sp.period)) ? (first(sp.period) as PeriodKind) : "year",
    kind: isContactKind(first(sp.kind)) ? (first(sp.kind) as ContactKind) : "",
    due: isDue(first(sp.due)) ? first(sp.due) : "",
    miss: first(sp.miss) === "1",
    deadline: isDeadline(first(sp.deadline)) ? (first(sp.deadline) as Deadline) : "",
  };
}

/** "?p=…&q=…" for this list with some values changed; defaults are left out. */
export function listHref(q: ListQuery, change: Partial<ListQuery>): string {
  const v = { ...q, ...change };
  const u = new URLSearchParams();
  u.set("view", v.view);   // always: /sales with no view opens the first tab, which members can reorder
  if (v.pipeline !== "all") u.set("p", v.pipeline);
  if (v.q) u.set("q", v.q);
  if (v.status) u.set("status", v.status);
  if (v.sort !== "deadline") u.set("sort", v.sort);
  if (v.archived) u.set("archived", "1");
  if (v.mine) u.set("mine", "1");
  if (v.per !== PAGE_SIZE) u.set("per", String(v.per));
  if (v.gsort !== "budget") u.set("gsort", v.gsort);
  if (v.period !== "year") u.set("period", v.period);
  if (v.kind) u.set("kind", v.kind);
  if (v.due) u.set("due", v.due);
  if (v.miss) u.set("miss", "1");   // active leads without a budget or a win rate, from every list
  if (v.deadline) u.set("deadline", v.deadline);
  if (v.page > 1) u.set("page", String(v.page));
  return `?${u}`;
}

/** Page links: the first, the last and two either side of the current one. */
export function pageItems(page: number, pages: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) out.push(i);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

/** The pipeline's cards from grouped counts (lib/sales/summary.ts shape). */
export function summaryFromGroups(
  byStatus: { statusId: string; n: number }[],
  money: { statusId: string; currency: string; sum: number }[],
): Summary {
  const outcome = (id: string) => STATUSES.find((s) => s.id === id)?.outcome ?? "open";
  const totals = { all: 0, open: 0, won: 0, dropped: 0 };
  for (const g of byStatus) {
    totals.all += g.n;
    const o = outcome(g.statusId);
    if (o === "won") totals.won += g.n;
    else if (o === "dropped") totals.dropped += g.n;
    else totals.open += g.n;
  }
  const statuses = STATUSES.flatMap((s) => {
    const n = byStatus.find((g) => g.statusId === s.id)?.n ?? 0;
    return n ? [{ label: s.label, key: s.id, outcome: s.outcome, count: n }] : [];
  });
  const sums = new Map<string, { currency: Money["currency"]; open: number; won: number }>();
  for (const m of money) {
    const o = outcome(m.statusId);
    if (o === "dropped") continue;
    const t = sums.get(m.currency) ?? { currency: m.currency as Money["currency"], open: 0, won: 0 };
    if (o === "won") t.won += m.sum;
    else t.open += m.sum;
    sums.set(m.currency, t);
  }
  return { totals, statuses, money: [...sums.values()] };
}
