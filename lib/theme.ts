// lib/theme.ts — light / dark / system, chosen with the icons in the header.
// The choice is a cookie (lib/theme-cookie.ts) so the server renders the right
// data-theme on <html> and the page never flashes the wrong colors. "system"
// leaves the attribute off; globals.css then follows prefers-color-scheme.
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "theme";

export const isTheme = (v: unknown): v is Theme => THEMES.some((t) => t === v);

export const parseTheme = (v: unknown): Theme => (isTheme(v) ? v : "system");

export const themeAttr = (theme: Theme): "light" | "dark" | undefined => (theme === "system" ? undefined : theme);

/** The draft page in the frame (app/embed/dummy) gets the same data-theme. */
export function injectTheme(html: string, theme: Theme): string {
  const attr = themeAttr(theme);
  return attr ? html.replace(/<html\b([^>]*)>/, `<html$1 data-theme="${attr}">`) : html;
}
