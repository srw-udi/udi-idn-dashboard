// lib/theme-cookie.ts — reads the theme cookie (kept apart from lib/theme.ts so
// that module stays pure and testable without Next).
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE, type Theme } from "@/lib/theme";

export async function getTheme(): Promise<Theme> {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}
