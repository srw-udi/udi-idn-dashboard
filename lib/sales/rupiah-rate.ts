// lib/sales/rupiah-rate.ts — reads Monday's won → rupiah rate once a week and
// keeps it in app_settings. The source is Frankfurter (the European Central
// Bank's daily reference rates; free, no key, any past day). Nothing about the
// dashboard is sent. When it does not answer, the last rate stays in use.
import { krwRate, saveWeeklyRate, weeklyRate } from "@/lib/settings";
import { hasDashboardDb } from "@/lib/session";
import { mondayToFetch, readWeekly, rpRate, type RpRate, type Weekly } from "./rupiah";
import { todayJakarta } from "./week";

const WAIT = 2500, AGAIN = 30 * 60_000;
let tried = 0;   // per server: a service that is down slows one page in half an hour, not each

async function fetchWeekly(monday: string, today: string): Promise<Weekly | null> {
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/${monday}?base=KRW&symbols=IDR`, { signal: AbortSignal.timeout(WAIT), cache: "no-store" });
    return r.ok ? readWeekly(await r.json(), monday, today, new Date().toISOString()) : null;
  } catch (e) {
    console.error("sales: the rupiah rate did not load", e instanceof Error ? e.message : e);
    return null;
  }
}

/** The rate for the rupiah next to won amounts; fetched when this week's is not here yet. */
export async function rupiahRate(): Promise<RpRate> {
  const [have, { rate: set }] = await Promise.all([weeklyRate(), krwRate()]);
  const today = todayJakarta(), monday = mondayToFetch(have, today);
  if (!monday || !hasDashboardDb() || Date.now() - tried < AGAIN) return rpRate(have, set);
  tried = Date.now();
  const got = await fetchWeekly(monday, today);
  if (!got || (have && got.week <= have.week)) return rpRate(have, set);
  await saveWeeklyRate(got).catch((e) => console.error("sales: the rupiah rate was not saved", e));
  return rpRate(got, set);
}
