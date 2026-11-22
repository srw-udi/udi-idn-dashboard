// lib/tabs.ts — the tab bar: Action AI (live) and the v0.3 draft's dummy tabs,
// and which of those are hidden. Priorities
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

/**
 * The draft's tabs in its order; "learners" is the live Action AI page at "/".
 * "sales" is live too: app/sales/page.tsx takes /sales before the draft's route.
 */
export const DUMMY_VIEWS = ["priorities", "map", "projects", "sales", "sprint", "definitions"] as const;
export type DummyView = (typeof DUMMY_VIEWS)[number];

export const visibleDummyViews = (hidden: readonly string[]): DummyView[] => DUMMY_VIEWS.filter((v) => !hidden.includes(v));

/** "/map" → "map"; null for anything that is not a shown dummy view. */
export function dummyViewOf(segment: string, hidden: readonly string[]): DummyView | null {
  return (visibleDummyViews(hidden) as string[]).includes(segment) ? (segment as DummyView) : null;
}

/** The draft has English and Korean only. */
export const draftLang = (lang: string): "en" | "ko" => (lang === "ko" ? "ko" : "en");

/** Tells the draft page which tabs to leave out (window.HIDDEN_VIEWS) and whether it sits inside the app shell. */
export function injectHiddenTabs(html: string, hidden: ToggleableTab[], opts: { embed?: boolean } = {}): string {
  const flags = `window.HIDDEN_VIEWS=${JSON.stringify(hidden)};` + (opts.embed ? "window.EMBEDDED=true;" : "");
  return html.replace("<script>", `<script>${flags}</script><script>`);
}
