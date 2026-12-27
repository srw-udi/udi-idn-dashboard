// lib/sales/tabs.ts — the order, names and audience of the tabs inside Sales.
// Members set them for everyone (order and names follow lib/tab-names.ts) and
// choose which tabs HQ's viewers see. Stored as JSON in app_settings
// (sales_tabs). Pure.
import type { PipelineKind } from "./parse";
import type { View } from "./list";

export const SALES_TABS = ["week", "plan", "contacts", "clients", "partners", "rfps", "global"] as const;
export type SalesTab = (typeof SALES_TABS)[number];
export { TAB_LANGS, applyTranslation, moveTab, readTranslation, renameTab, tabLabel, type TabLang } from "@/lib/tab-names";
import { parseNamedTabs, type NamedTabs } from "@/lib/tab-names";

export type SalesTabs = NamedTabs<SalesTab> & {
  membersOnly: SalesTab[];                              // hidden from HQ (viewers); the plan by default
};

/** Client contacts: never open to HQ's viewers, whatever the stored setting says. */
const ALWAYS_MEMBERS: readonly SalesTab[] = ["contacts"];
export const isAlwaysMembers = (t: SalesTab) => ALWAYS_MEMBERS.includes(t);

const MEMBERS_ONLY_DEFAULT: SalesTab[] = ["plan"];
const isTab = (v: unknown): v is SalesTab => (SALES_TABS as readonly unknown[]).includes(v);

export function parseSalesTabs(raw: string | null): SalesTabs {
  let j: { order?: unknown; names?: unknown; stale?: unknown; membersOnly?: unknown } = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const membersOnly = Array.isArray(j.membersOnly) ? [...new Set(j.membersOnly.filter(isTab))] : [...MEMBERS_ONLY_DEFAULT];
  return { ...parseNamedTabs(j, SALES_TABS), membersOnly };
}

/** A tab for members only (hidden from HQ's viewers), or open to everyone signed in. */
export function setMembersOnly(c: SalesTabs, tab: SalesTab, only: boolean): SalesTabs {
  const rest = c.membersOnly.filter((t) => t !== tab);
  return { ...c, membersOnly: only ? SALES_TABS.filter((t) => t === tab || rest.includes(t)) : rest };
}

/** Members see every tab; HQ (viewers) the tabs not marked members-only. */
export const canSeeTab = (c: SalesTabs, tab: SalesTab, member: boolean) => member || (!isAlwaysMembers(tab) && !c.membersOnly.includes(tab));
export const visibleTabs = (c: SalesTabs, member: boolean) => c.order.filter((t) => canSeeTab(c, t, member));
/** The first tab this person may see; null when every tab is members-only and they are not a member. */
export const homeOf = (c: SalesTabs, member: boolean): SalesTab | null => visibleTabs(c, member)[0] ?? null;

/** The tab a list belongs to. */
export const tabOf = (q: { view: View; pipeline: PipelineKind }): SalesTab => (q.view === "pool" ? q.pipeline : q.view);

/** Which list a tab opens. */
export function tabQuery(t: SalesTab): { view: View; pipeline?: PipelineKind } {
  return t === "clients" || t === "partners" || t === "rfps" ? { view: "pool", pipeline: t } : { view: t };
}
