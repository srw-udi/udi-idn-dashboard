// lib/tabs.ts — which tabs of the v0.3 draft (/tabs) are hidden. Priorities
// and Sprint start hidden; only sandy@udimpact.ai may show or hide them. Pure.
import { normalizeEmail } from "./access";

export const TOGGLEABLE_TABS = ["priorities", "sprint"] as const;
export type ToggleableTab = (typeof TOGGLEABLE_TABS)[number];
export const DEFAULT_HIDDEN: ToggleableTab[] = ["priorities", "sprint"];
export const TAB_OWNER_EMAIL = "sandy@udimpact.ai";

export const canToggleTabs = (email: string) => normalizeEmail(email) === TAB_OWNER_EMAIL;

export const isToggleableTab = (v: string): v is ToggleableTab => (TOGGLEABLE_TABS as readonly string[]).includes(v);

/** "sprint, priorities" → ["priorities", "sprint"]: known tabs only, once each, fixed order. */
export function parseHidden(s: string): ToggleableTab[] {
  const set = new Set(s.split(",").map((x) => x.trim().toLowerCase()));
  return TOGGLEABLE_TABS.filter((t) => set.has(t));
}

/** Without a stored setting: HIDDEN_TABS when set (empty = show all), else the default. */
export function hiddenFromEnv(env: { HIDDEN_TABS?: string }): ToggleableTab[] {
  return env.HIDDEN_TABS === undefined ? [...DEFAULT_HIDDEN] : parseHidden(env.HIDDEN_TABS);
}

export function toggleTab(hidden: ToggleableTab[], tab: ToggleableTab, hide: boolean): ToggleableTab[] {
  return TOGGLEABLE_TABS.filter((t) => (t === tab ? hide : hidden.includes(t)));
}

/** Tells the draft page which tabs to leave out (it reads window.HIDDEN_VIEWS). */
export function injectHiddenTabs(html: string, hidden: ToggleableTab[]): string {
  return html.replace("<script>", `<script>window.HIDDEN_VIEWS=${JSON.stringify(hidden)};</script><script>`);
}
