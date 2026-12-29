// lib/sales/tabs.ts — the order, names and audience of the tabs inside Sales.
// Members set them for everyone (order and names follow lib/tab-names.ts) and
// choose which tabs HQ's viewers see. Stored as JSON in app_settings
// (sales_tabs). Pure.
import type { View } from "./list";

export const SALES_TABS = ["home", "followups", "accounts", "contacts", "global"] as const;
export type SalesTab = (typeof SALES_TABS)[number];
export { TAB_LANGS, applyTranslation, moveTab, readTranslation, renameTab, tabLabel, type TabLang } from "@/lib/tab-names";
import { parseNamedTabs, type NamedTabs } from "@/lib/tab-names";

export type SalesTabs = NamedTabs<SalesTab> & {
  membersOnly: SalesTab[];                              // hidden from HQ (viewers)
};

/** Client contacts: never open to HQ's viewers, whatever the stored setting says. */
const ALWAYS_MEMBERS: readonly SalesTab[] = ["contacts"];
export const isAlwaysMembers = (t: SalesTab) => ALWAYS_MEMBERS.includes(t);

/** Tabs that became part of another one: whoever could not see the old one does not see the new one. */
const MERGED: Record<string, SalesTab> = { week: "followups", clients: "accounts", partners: "accounts", rfps: "accounts" };
const isTab = (v: unknown): v is SalesTab => (SALES_TABS as readonly unknown[]).includes(v);

/** A tab added after the order was saved goes behind the one it follows in the built-in order, not to the end. */
function withNew(stored: unknown): SalesTab[] {
  const order = [...new Set((Array.isArray(stored) ? stored : []).filter(isTab))];
  SALES_TABS.forEach((t, i) => {
    if (order.includes(t)) return;
    const before = SALES_TABS.slice(0, i).reverse().find((x) => order.includes(x));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, t);
  });
  return order;
}

export function parseSalesTabs(raw: string | null): SalesTabs {
  let j: { order?: unknown; names?: unknown; stale?: unknown; membersOnly?: unknown } = {};
  try { j = raw ? JSON.parse(raw) : {}; } catch { j = {}; }
  const membersOnly = Array.isArray(j.membersOnly) ? [...new Set(j.membersOnly.map((v) => MERGED[v as string] ?? v).filter(isTab))] : [];
  // Home shows the figures of the follow-ups and the Global report: closed to HQ when one of those was, until members choose
  const knowsHome = Array.isArray(j.order) && j.order.includes("home");
  if (!knowsHome && !membersOnly.includes("home") && membersOnly.some((t) => t === "followups" || t === "global")) membersOnly.unshift("home");
  return { ...parseNamedTabs({ ...j, order: withNew(j.order) }, SALES_TABS), membersOnly };
}

/** A tab for members only (hidden from HQ's viewers), or open to everyone signed in. */
export function setMembersOnly(c: SalesTabs, tab: SalesTab, only: boolean): SalesTabs {
  const rest = c.membersOnly.filter((t) => t !== tab);
  return { ...c, membersOnly: only ? SALES_TABS.filter((t) => t === tab || rest.includes(t)) : rest };
}

/** Members see every tab; HQ (viewers) the tabs not marked members-only. */
export const canSeeTab = (c: SalesTabs, tab: SalesTab, member: boolean) => member || (!isAlwaysMembers(tab) && !c.membersOnly.includes(tab));
export const visibleTabs = (c: SalesTabs, member: boolean) => c.order.filter((t) => canSeeTab(c, t, member));
/** The row of tabs: the Global report opens from Accounts, so it is a tab only for someone who cannot see that one. */
export const navTabs = (c: SalesTabs, member: boolean) => visibleTabs(c, member).filter((t) => t !== "global" || !canSeeTab(c, "accounts", member));
/** The first tab this person may see; null when every tab is members-only and they are not a member. */
export const homeOf = (c: SalesTabs, member: boolean): SalesTab | null => navTabs(c, member)[0] ?? null;

/** The tab a list belongs to. */
export const tabOf = (q: { view: View }): SalesTab => (q.view === "pool" ? "accounts" : q.view === "plan" ? "followups" : q.view);

/** Which list a tab opens. */
export const tabQuery = (t: SalesTab): { view: View } => ({ view: t === "accounts" ? "pool" : t });
