// lib/kpi/campaigns.ts — campaign links tracked on the Action AI page, each with
// the same learner funnel as the internship campaign card.
//
//   The Launchpad API (/api/v1/campaigns, LAUNCHPAD_API_URL + LAUNCHPAD_API_KEY)
//   turns a code into its link id, label and link numbers (opens, accounts,
//   joined). The funnel comes from the read-only count: FUNNEL_DAILY rows carry
//   profiles.source_campaign_id, so a link's funnel is its rows added up, with
//   the same people and stages as every other funnel on the page.
//
// Pure: no fetch.
import { COHORT_STAGES, type CohortDay, type CohortStage } from "./cohort";

/** Campaign codes on the page until an admin chooses others in /admin (app_settings "tracked_campaigns"). */
export const TRACKED_CAMPAIGNS = ["FRT-OCT-2026", "SQD-CHLG"] as const;
/** At most this many campaign funnels on the overview. */
export const MAX_TRACKED = 6;

/** The stored choice (a JSON list of codes). Never set, or unreadable: the defaults. An empty list stays empty. */
export function parseTrackedSetting(value: string | null): string[] {
  if (value === null) return [...TRACKED_CAMPAIGNS];
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { return [...TRACKED_CAMPAIGNS]; }
  if (!Array.isArray(raw)) return [...TRACKED_CAMPAIGNS];
  return [...new Set(raw.filter((c): c is string => typeof c === "string").map((c) => c.trim()).filter(Boolean))];
}

/** An admin's ticks: codes the API knows, once each, in the API's order, at most MAX_TRACKED. */
export function pickTracked(ticked: string[], list: CampaignLink[]): string[] {
  const set = new Set(ticked);
  return list.filter((c) => set.has(c.code)).map((c) => c.code).filter((c, i, a) => a.indexOf(c) === i).slice(0, MAX_TRACKED);
}

type Env = Record<string, string | undefined>;

export function launchpadApi(env: Env = process.env): { url: string; key: string } | null {
  const url = env.LAUNCHPAD_API_URL?.trim(), key = env.LAUNCHPAD_API_KEY?.trim();
  return url && key ? { url: url.replace(/\/+$/, ""), key } : null;
}

export type LinkTotals = { opens: number; accounts: number; joined: number };
export type CampaignLink = { id: number; code: string; label: string | null; active: boolean; program: { id: number; name: string }; totals: LinkTotals };
/**
 * One campaign = one code. A code can be used by links in several programs
 * (FRT-EMAIL): they are added up, and every page works on these groups.
 * `id` is the first link's id (a stable key); `ids` are all of them.
 */
export type Campaign = CampaignLink & { ids: number[]; programs: { id: number; name: string }[] };

/** The API's links grouped by code, in the API's order of first appearance. */
export function groupByCode(list: CampaignLink[]): Campaign[] {
  const by = new Map<string, Campaign>();
  for (const c of list) {
    const g = by.get(c.code);
    if (!g) { by.set(c.code, { ...c, totals: { ...c.totals }, ids: [c.id], programs: [c.program] }); continue; }
    g.ids.push(c.id);
    if (!g.programs.some((p) => p.id === c.program.id)) g.programs.push(c.program);
    g.label ??= c.label;
    g.active ||= c.active;
    g.totals = { opens: g.totals.opens + c.totals.opens, accounts: g.totals.accounts + c.totals.accounts, joined: g.totals.joined + c.totals.joined };
  }
  return [...by.values()];
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The /campaigns body, or null when it is not a list (an error body, a proxy page). */
export function parseCampaignList(body: unknown): CampaignLink[] | null {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const out: CampaignLink[] = [];
  for (const c of data) {
    const x = c as Partial<CampaignLink> | null;
    const t = x?.totals, p = x?.program;
    if (!x || !isNum(x.id) || typeof x.code !== "string" || !t || !isNum(t.opens) || !isNum(t.accounts) || !isNum(t.joined) || !p || !isNum(p.id)) continue;
    out.push({
      id: x.id, code: x.code, label: typeof x.label === "string" && x.label.trim() ? x.label.trim() : null, active: x.active !== false,
      program: { id: p.id, name: String(p.name ?? "") }, totals: { opens: t.opens, accounts: t.accounts, joined: t.joined },
    });
  }
  return out;
}

/** The tracked codes in their order, each with its campaign, or link null when the API does not know the code. */
export function trackedCampaigns<T extends CampaignLink>(list: T[], codes: readonly string[] = TRACKED_CAMPAIGNS): { code: string; link: T | null }[] {
  return codes.map((code) => ({ code, link: list.find((c) => c.code === code) ?? null }));
}

/** A campaign's learner funnel: the sign-up-day rows of its link(s) added up. */
export function campaignFunnelTotals(days: CohortDay[], linkIds: number | number[]): Record<CohortStage, number> {
  const ids = new Set(Array.isArray(linkIds) ? linkIds : [linkIds]);
  const t = Object.fromEntries(COHORT_STAGES.map((s) => [s, 0])) as Record<CohortStage, number>;
  for (const d of days) if (d.campaignId != null && ids.has(d.campaignId)) for (const s of COHORT_STAGES) t[s] += d[s];
  return t;
}

/** The /admin list: chosen links first, then most accounts first, then by code. */
export function pickerOrder<T extends CampaignLink>(list: T[], chosen: string[]): T[] {
  const on = new Set(chosen);
  return [...list].sort((a, b) => Number(on.has(b.code)) - Number(on.has(a.code)) || b.totals.accounts - a.totals.accounts || (a.code < b.code ? -1 : 1));
}

/** The program every link belongs to, or null when they differ (then each row names its own). */
export function sharedProgram(list: (CampaignLink & { programs?: { name: string }[] })[]): string | null {
  const names = new Set(list.flatMap((c) => (c.programs ?? [c.program]).map((p) => p.name)));
  return names.size === 1 ? [...names][0] : null;
}
