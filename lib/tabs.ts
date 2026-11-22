// lib/tabs.ts — the tab bar: Action AI (live, at "/"), Sales (live) and the
// v0.3 draft's dummy tabs, and which of them are hidden. Every tab can be
// hidden, as long as one stays shown; Priorities and Sprint start hidden.
// Only sandy@udimpact.ai may show or hide them. Pure.
import { normalizeEmail } from "./access";

/**
 * The draft's tabs in its order. "sales" is live: app/sales/page.tsx takes
 * /sales before the draft's route.
 */
export const DUMMY_VIEWS = ["priorities", "map", "projects", "sales", "sprint", "definitions"] as const;
export type DummyView = (typeof DUMMY_VIEWS)[number];

/** Every tab in the bar, in its order; "kpi" is the Action AI page at "/". */
export const ALL_TABS = ["kpi", ...DUMMY_VIEWS] as const;
export const TOGGLEABLE_TABS = ALL_TABS;
export type ToggleableTab = (typeof ALL_TABS)[number];
export const DEFAULT_HIDDEN: ToggleableTab[] = ["priorities", "sprint"];
export const TAB_OWNER_EMAIL = "sandy@udimpact.ai";

export const canToggleTabs = (email: string) => normalizeEmail(email) === TAB_OWNER_EMAIL;

export const isToggleableTab = (v: string): v is ToggleableTab => (ALL_TABS as readonly string[]).includes(v);

/** "sprint, priorities" → ["priorities", "sprint"]: known tabs only, once each, in the bar's order. */
export function parseHidden(s: string): ToggleableTab[] {
  const set = new Set(s.split(",").map((x) => x.trim().toLowerCase()));
  return ALL_TABS.filter((t) => set.has(t));
}

/** Without a stored setting: HIDDEN_TABS when set (empty = show all), else the default. */
export function hiddenFromEnv(env: { HIDDEN_TABS?: string }): ToggleableTab[] {
  return env.HIDDEN_TABS === undefined ? [...DEFAULT_HIDDEN] : parseHidden(env.HIDDEN_TABS);
}

export function toggleTab(hidden: readonly ToggleableTab[], tab: ToggleableTab, hide: boolean): ToggleableTab[] {
  return ALL_TABS.filter((t) => (t === tab ? hide : hidden.includes(t)));
}

/** Null when allowed; "last_tab" when hiding would leave no tab shown. */
export function checkTabChange(hidden: readonly ToggleableTab[], tab: ToggleableTab, hide: boolean): "last_tab" | null {
  return hide && visibleTabs(toggleTab(hidden, tab, true)).length === 0 ? "last_tab" : null;
}

export const visibleTabs = (hidden: readonly string[]): ToggleableTab[] => ALL_TABS.filter((t) => !hidden.includes(t));

export const tabHref = (tab: ToggleableTab) => (tab === "kpi" ? "/" : `/${tab}`);

/** Where "/" and the logo lead: Action AI while shown, else the first shown tab. */
export const homeHref = (hidden: readonly string[]) => tabHref(visibleTabs(hidden)[0] ?? "kpi");

export const visibleDummyViews = (hidden: readonly string[]): DummyView[] => DUMMY_VIEWS.filter((v) => !hidden.includes(v));

/** "/map" → "map"; null for anything that is not a shown dummy view. */
export function dummyViewOf(segment: string, hidden: readonly string[]): DummyView | null {
  return (visibleDummyViews(hidden) as string[]).includes(segment) ? (segment as DummyView) : null;
}

/** The draft has English and Korean only. */
export const draftLang = (lang: string): "en" | "ko" => (lang === "ko" ? "ko" : "en");

/** Tells the draft page which tabs to leave out (window.HIDDEN_VIEWS) and whether it sits inside the app shell. */
export function injectHiddenTabs(html: string, hidden: readonly ToggleableTab[], opts: { embed?: boolean } = {}): string {
  const flags = `window.HIDDEN_VIEWS=${JSON.stringify(hidden)};` + (opts.embed ? "window.EMBEDDED=true;" : "");
  return html.replace("<script>", `<script>${flags}</script><script>`);
}
