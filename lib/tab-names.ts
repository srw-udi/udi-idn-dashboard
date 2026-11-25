// lib/tab-names.ts — order and custom names for a row of tabs, shared by the
// platform's tab bar (lib/tabs.ts) and the tabs inside Sales (lib/sales/tabs.ts).
// A name changed in one language waits for a translation of the others (an
// admin runs it with AI, lib/sales/translate.ts); until then those languages
// show the built-in name. Pure.

export const TAB_LANGS = ["en", "id", "ko"] as const;
export type TabLang = (typeof TAB_LANGS)[number];

export type NamedTabs<T extends string> = {
  order: T[];
  names: Partial<Record<T, Partial<Record<TabLang, string>>>>;
  stale: Partial<Record<T, TabLang[]>>;          // languages waiting for a translation
};

export const MAX_TAB_NAME = 40;
const isLang = (v: unknown): v is TabLang => (TAB_LANGS as readonly unknown[]).includes(v);
const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_TAB_NAME);

/** Order, names and stale languages from stored JSON: unknown tabs dropped, missing ones added in the built-in order. */
export function parseNamedTabs<T extends string>(j: { order?: unknown; names?: unknown; stale?: unknown }, all: readonly T[]): NamedTabs<T> {
  const isTab = (v: unknown): v is T => (all as readonly unknown[]).includes(v);
  const order = [...new Set(Array.isArray(j.order) ? j.order.filter(isTab) : [])];
  for (const t of all) if (!order.includes(t)) order.push(t);
  const names: NamedTabs<T>["names"] = {};
  for (const [t, v] of Object.entries(j.names && typeof j.names === "object" ? j.names : {})) {
    if (!isTab(t) || !v || typeof v !== "object") continue;
    const per = Object.fromEntries(Object.entries(v).filter(([l, n]) => isLang(l) && typeof n === "string" && n.trim()));
    if (Object.keys(per).length) names[t] = per;
  }
  const stale: NamedTabs<T>["stale"] = {};
  for (const [t, v] of Object.entries(j.stale && typeof j.stale === "object" ? j.stale : {})) {
    if (isTab(t) && Array.isArray(v) && names[t]) stale[t] = v.filter(isLang);
  }
  return { order, names, stale };
}

export function moveTab<C extends NamedTabs<string>>(c: C, tab: C["order"][number], by: number): C {
  const i = c.order.indexOf(tab), j = i + by;
  if (i < 0 || j < 0 || j >= c.order.length || by === 0) return c;
  const order = [...c.order];
  [order[i], order[j]] = [order[j], order[i]];
  return { ...c, order };
}

/** A name in one language; the other languages wait for a translation. Empty = the built-in names again. */
export function renameTab<C extends NamedTabs<string>>(c: C, tab: C["order"][number], lang: TabLang, name: string): C {
  const n = clean(name);
  const names = { ...c.names }, stale = { ...c.stale };
  if (!n) { delete names[tab]; delete stale[tab]; return { ...c, names, stale }; }
  names[tab] = { [lang]: n } as Partial<Record<TabLang, string>>;
  stale[tab] = TAB_LANGS.filter((l) => l !== lang);
  return { ...c, names, stale };
}

/** Fills the languages that were waiting, keeps the one a member typed. */
export function applyTranslation<C extends NamedTabs<string>>(c: C, tab: C["order"][number], t: Record<TabLang, string>): C {
  const waiting = c.stale[tab] ?? [];
  const per = { ...(c.names[tab] ?? {}) };
  for (const l of waiting) if (t[l]?.trim()) per[l] = clean(t[l]);
  const names = { ...c.names, [tab]: per }, stale = { ...c.stale };
  delete stale[tab];
  return { ...c, names, stale };
}

/** The custom name in this language, or null for the built-in one. */
export const tabLabel = <C extends NamedTabs<string>>(c: C, tab: C["order"][number], lang: TabLang): string | null =>
  c.stale[tab]?.includes(lang) ? null : c.names[tab]?.[lang] ?? null;

/** The language a waiting name was typed in. */
export const typedLang = <C extends NamedTabs<string>>(c: C, tab: C["order"][number]): TabLang | undefined =>
  TAB_LANGS.find((l) => c.names[tab]?.[l] && !c.stale[tab]?.includes(l));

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
    out[l] = clean(v);
  }
  out[from] = typed;
  return out;
}
