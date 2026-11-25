// lib/sales/tabs.ts — the order and names of the tabs inside Sales. Members set
// them for everyone; a name changed in one language waits for a translation of
// the others (an admin runs it with AI), and until then those languages show
// the built-in name. Stored as JSON in app_settings (sales_tabs). Pure.
import type { PipelineKind } from "./parse";
import type { View } from "./list";

export const SALES_TABS = ["week", "plan", "clients", "partners", "rfps", "global"] as const;
export type SalesTab = (typeof SALES_TABS)[number];
export const TAB_LANGS = ["en", "id", "ko"] as const;
export type TabLang = (typeof TAB_LANGS)[number];

export type SalesTabs = {
  order: SalesTab[];
  names: Partial<Record<SalesTab, Partial<Record<TabLang, string>>>>;
  stale: Partial<Record<SalesTab, TabLang[]>>;          // languages waiting for a translation
  membersOnly: SalesTab[];                              // hidden from HQ (viewers); the plan by default
};

const MEMBERS_ONLY_DEFAULT: SalesTab[] = ["plan"];

const MAX_NAME = 40;
const isTab = (v: unknown): v is SalesTab => (SALES_TABS as readonly unknown[]).includes(v);
const isLang = (v: unknown): v is TabLang => (TAB_LANGS as readonly unknown[]).includes(v);

export function parseSalesTabs(raw: string | null): SalesTabs {
  let j: { order?: unknown; names?: unknown; stale?: unknown; membersOnly?: unknown } = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const order = [...new Set(Array.isArray(j.order) ? j.order.filter(isTab) : [])];
  for (const t of SALES_TABS) if (!order.includes(t)) order.push(t);
  const names: SalesTabs["names"] = {};
  for (const [t, v] of Object.entries(j.names && typeof j.names === "object" ? j.names : {})) {
    if (!isTab(t) || !v || typeof v !== "object") continue;
    const per = Object.fromEntries(Object.entries(v).filter(([l, n]) => isLang(l) && typeof n === "string" && n.trim()));
    if (Object.keys(per).length) names[t] = per;
  }
  const stale: SalesTabs["stale"] = {};
  for (const [t, v] of Object.entries(j.stale && typeof j.stale === "object" ? j.stale : {})) {
    if (isTab(t) && Array.isArray(v) && names[t]) stale[t] = v.filter(isLang);
  }
  const membersOnly = Array.isArray(j.membersOnly) ? [...new Set(j.membersOnly.filter(isTab))] : [...MEMBERS_ONLY_DEFAULT];
  return { order, names, stale, membersOnly };
}

/** A tab for members only (hidden from HQ's viewers), or open to everyone signed in. */
export function setMembersOnly(c: SalesTabs, tab: SalesTab, only: boolean): SalesTabs {
  const rest = c.membersOnly.filter((t) => t !== tab);
  return { ...c, membersOnly: only ? SALES_TABS.filter((t) => t === tab || rest.includes(t)) : rest };
}

export function moveTab(c: SalesTabs, tab: SalesTab, by: number): SalesTabs {
  const i = c.order.indexOf(tab), j = i + by;
  if (i < 0 || j < 0 || j >= c.order.length || by === 0) return c;
  const order = [...c.order];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...c, order };
}

/** A name in one language; the other languages wait for a translation. Empty = the built-in names again. */
export function renameTab(c: SalesTabs, tab: SalesTab, lang: TabLang, name: string): SalesTabs {
  const n = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  const names = { ...c.names }, stale = { ...c.stale };
  if (!n) { delete names[tab]; delete stale[tab]; return { ...c, names, stale }; }
  names[tab] = { [lang]: n };
  stale[tab] = TAB_LANGS.filter((l) => l !== lang);
  return { ...c, names, stale };
}

/** Fills the languages that were waiting, keeps the one a member typed. */
export function applyTranslation(c: SalesTabs, tab: SalesTab, t: Record<TabLang, string>): SalesTabs {
  const waiting = c.stale[tab] ?? [];
  const per = { ...(c.names[tab] ?? {}) };
  for (const l of waiting) if (t[l]?.trim()) per[l] = t[l].replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  const names = { ...c.names, [tab]: per }, stale = { ...c.stale };
  delete stale[tab];
  return { ...c, names, stale };
}

/** The custom name in this language, or null for the built-in one. */
export const tabLabel = (c: SalesTabs, tab: SalesTab, lang: TabLang): string | null =>
  c.stale[tab]?.includes(lang) ? null : c.names[tab]?.[lang] ?? null;

/** Members see every tab; HQ (viewers) the tabs not marked members-only. */
export const canSeeTab = (c: SalesTabs, tab: SalesTab, member: boolean) => member || !c.membersOnly.includes(tab);
export const visibleTabs = (c: SalesTabs, member: boolean) => c.order.filter((t) => canSeeTab(c, t, member));
/** The first tab this person may see; null when every tab is members-only and they are not a member. */
export const homeOf = (c: SalesTabs, member: boolean): SalesTab | null => visibleTabs(c, member)[0] ?? null;

/** The tab a list belongs to. */
export const tabOf = (q: { view: View; pipeline: PipelineKind }): SalesTab => (q.view === "pool" ? q.pipeline : q.view);

/** Which list a tab opens. */
export function tabQuery(t: SalesTab): { view: View; pipeline?: PipelineKind } {
  return t === "clients" || t === "partners" || t === "rfps" ? { view: "pool", pipeline: t } : { view: t };
}

/**
 * The names an AI reply carries ({en, id, ko}), or null when one is missing or
 * empty. The language the member typed keeps their exact words.
 */
export function readTranslation(json: unknown, from: TabLang, typed: string): Record<TabLang, string> | null {
  if (!json || typeof json !== "object") return null;
  const out = {} as Record<TabLang, string>;
  for (const l of TAB_LANGS) {
    const v = (json as Record<string, unknown>)[l];
    if (typeof v !== "string" || !v.trim()) return null;
    out[l] = v.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  }
  out[from] = typed;
  return out;
}
