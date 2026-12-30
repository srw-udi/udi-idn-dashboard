// lib/settings.ts — reads and writes app settings: the dashboard database when
// DATABASE_URL is set, otherwise HIDDEN_TABS (env) or the defaults in lib/tabs.ts.
import { cache } from "react";
import { parseWeekends } from "@/lib/sales/week";
import { prisma } from "@/lib/db";
import { parseSalesTabs, type SalesTabs } from "@/lib/sales/tabs";
import { parseHiddenCards, parseTargets, type SalesCard, type Targets } from "@/lib/sales/prefs";
import { hasDashboardDb } from "@/lib/session";
import { hiddenFromEnv, parseHidden, parseTopTabs, type ToggleableTab, type TopTabs } from "@/lib/tabs";
import { TRACKED_CAMPAIGNS, parseTrackedSetting } from "@/lib/kpi/campaigns";
import { parsePrices, parseRate, type Price, type Prices } from "@/lib/ai/usage";
import { parseCaps, type Caps } from "@/lib/ai/chat-rules";
import { parseWeekly, type Weekly } from "@/lib/sales/rupiah";
import { parseEvery } from "@/lib/sales/freshness";

// A page needs up to ten settings: all rows in one query, once per request.
// Outside a page (actions, routes) React does not cache, so a save is read back fresh.
const allSettings = cache(async () => new Map((await prisma.setting.findMany()).map((r) => [r.key, r])));
const setting = async (key: string) => (await allSettings()).get(key) ?? null;

const HIDDEN_TABS = "hidden_tabs";

export async function hiddenTabs(): Promise<ToggleableTab[]> {
  if (!hasDashboardDb()) return hiddenFromEnv({ HIDDEN_TABS: process.env.HIDDEN_TABS });
  const row = await setting(HIDDEN_TABS);
  return row ? parseHidden(row.value) : hiddenFromEnv({ HIDDEN_TABS: process.env.HIDDEN_TABS });
}

export async function saveHiddenTabs(hidden: ToggleableTab[], by: string) {
  const value = hidden.join(",");
  await prisma.setting.upsert({
    where: { key: HIDDEN_TABS },
    create: { key: HIDDEN_TABS, value, updatedBy: by },
    update: { value, updatedBy: by },
  });
}

// The tab bar's order and custom names (lib/tabs.ts). Only sandy@ changes them.
const TOP_TABS = "top_tabs";

export async function topTabs(): Promise<TopTabs> {
  if (!hasDashboardDb()) return parseTopTabs(null);
  return parseTopTabs((await setting(TOP_TABS))?.value ?? null);
}

export async function saveTopTabs(tabs: TopTabs, by: string) {
  const value = JSON.stringify(tabs);
  await prisma.setting.upsert({ where: { key: TOP_TABS }, create: { key: TOP_TABS, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// The rupiah → KRW rate for the Global report (lib/sales/global.ts). Members
// (editors and admins) set it; null until someone does.
const KRW_RATE = "krw_per_idr";

export async function krwRate(): Promise<{ rate: number | null; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { rate: null, by: null, at: null };
  const row = await setting(KRW_RATE);
  const rate = row ? Number(row.value) : NaN;
  return Number.isFinite(rate) && rate > 0 ? { rate, by: row!.updatedBy, at: row!.updatedAt } : { rate: null, by: null, at: null };
}

export async function saveKrwRate(rate: number, by: string) {
  const value = String(rate);
  await prisma.setting.upsert({ where: { key: KRW_RATE }, create: { key: KRW_RATE, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// Monday's won → rupiah rate, for the rupiah next to won amounts (lib/sales/rupiah-rate.ts).
const WEEKLY_RATE = "sales_rupiah_rate";
export const weeklyRate = async (): Promise<Weekly | null> => (hasDashboardDb() ? parseWeekly((await setting(WEEKLY_RATE))?.value) : null);
export async function saveWeeklyRate(w: Weekly) {
  const value = JSON.stringify(w);
  await prisma.setting.upsert({ where: { key: WEEKLY_RATE }, create: { key: WEEKLY_RATE, value }, update: { value } });
}

// The order and names of the tabs inside Sales (lib/sales/tabs.ts). Members set them.
const SALES_TABS_KEY = "sales_tabs";

export async function salesTabs(): Promise<{ tabs: SalesTabs; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { tabs: parseSalesTabs(null), by: null, at: null };
  const row = await setting(SALES_TABS_KEY);
  return { tabs: parseSalesTabs(row?.value ?? null), by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveSalesTabs(tabs: SalesTabs, by: string) {
  const value = JSON.stringify(tabs);
  await prisma.setting.upsert({ where: { key: SALES_TABS_KEY }, create: { key: SALES_TABS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// Cards hidden on the Sales tab and HQ's targets (lib/sales/prefs.ts). Members set them.
const SALES_CARDS_KEY = "sales_cards";
const SALES_TARGETS_KEY = "sales_targets";

export async function salesCards(): Promise<SalesCard[]> {
  if (!hasDashboardDb()) return [];
  return parseHiddenCards((await setting(SALES_CARDS_KEY))?.value ?? null);
}

export async function saveSalesCards(hidden: SalesCard[], by: string) {
  const value = JSON.stringify(hidden);
  await prisma.setting.upsert({ where: { key: SALES_CARDS_KEY }, create: { key: SALES_CARDS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

export async function salesTargets(): Promise<{ targets: Targets; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { targets: parseTargets(null), by: null, at: null };
  const row = await setting(SALES_TARGETS_KEY);
  return { targets: parseTargets(row?.value ?? null), by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveSalesTargets(targets: Targets, by: string) {
  const value = JSON.stringify(targets);
  await prisma.setting.upsert({ where: { key: SALES_TARGETS_KEY }, create: { key: SALES_TARGETS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// The leader invited to every contact follow-up beside the owner (lib/sales/contact-calendar.ts). Members set it; "" = nobody.
const SALES_LEADER_KEY = "sales_followup_leader";

export async function salesLeader(): Promise<{ email: string; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { email: "", by: null, at: null };
  const row = await setting(SALES_LEADER_KEY);
  return { email: row?.value ?? "", by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveSalesLeader(value: string, by: string) {
  await prisma.setting.upsert({ where: { key: SALES_LEADER_KEY }, create: { key: SALES_LEADER_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// How often the Sales sheet is expected to be uploaded, in days (lib/sales/freshness.ts). Members set it.
const SALES_UPLOAD_EVERY_KEY = "sales_upload_every";

export async function salesUploadEvery(): Promise<{ days: number; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { days: parseEvery(null), by: null, at: null };
  const row = await setting(SALES_UPLOAD_EVERY_KEY);
  return { days: parseEvery(row?.value ?? null), by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveSalesUploadEvery(days: number, by: string) {
  const value = String(days);
  await prisma.setting.upsert({ where: { key: SALES_UPLOAD_EVERY_KEY }, create: { key: SALES_UPLOAD_EVERY_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// Whether follow-ups are also planned on Saturday and Sunday (lib/sales/week.ts). Off until a member turns it on.
const SALES_WEEKENDS_KEY = "sales_weekends";

export async function salesWeekends(): Promise<{ on: boolean; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { on: parseWeekends(null), by: null, at: null };
  const row = await setting(SALES_WEEKENDS_KEY);
  return { on: parseWeekends(row?.value ?? null), by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveSalesWeekends(on: boolean, by: string) {
  const value = on ? "1" : "0";
  await prisma.setting.upsert({ where: { key: SALES_WEEKENDS_KEY }, create: { key: SALES_WEEKENDS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// The campaign links with a funnel on the Action AI overview (lib/kpi/campaigns.ts). Admins choose them in /admin.
const TRACKED_CAMPAIGNS_KEY = "tracked_campaigns";

export async function trackedCampaignCodes(): Promise<{ codes: string[]; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { codes: [...TRACKED_CAMPAIGNS], by: null, at: null };
  const row = await setting(TRACKED_CAMPAIGNS_KEY);
  return { codes: parseTrackedSetting(row?.value ?? null), by: row?.updatedBy ?? null, at: row?.updatedAt ?? null };
}

export async function saveTrackedCampaignCodes(codes: string[], by: string) {
  const value = JSON.stringify(codes);
  await prisma.setting.upsert({ where: { key: TRACKED_CAMPAIGNS_KEY }, create: { key: TRACKED_CAMPAIGNS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// AI prices (USD per million tokens, per model) and the rupiah rate, for the
// estimated cost of AI usage on /admin (lib/ai/usage.ts). Admins enter them.
const AI_PRICES_KEY = "ai_prices";
const IDR_PER_USD_KEY = "idr_per_usd";

export async function aiPrices(): Promise<{ prices: Prices; rate: number | null; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { prices: {}, rate: null, by: null, at: null };
  const [p, r] = await Promise.all([
    setting(AI_PRICES_KEY),
    setting(IDR_PER_USD_KEY),
  ]);
  const last = [p, r].filter((x) => !!x).sort((a, b) => +b!.updatedAt - +a!.updatedAt)[0];
  return { prices: parsePrices(p?.value ?? null), rate: parseRate(r?.value ?? null), by: last?.updatedBy ?? null, at: last?.updatedAt ?? null };
}

export async function saveAiPrice(model: string, price: Price | null, by: string) {
  const { prices } = await aiPrices();
  if (price) prices[model] = price; else delete prices[model];
  const value = JSON.stringify(prices);
  await prisma.setting.upsert({ where: { key: AI_PRICES_KEY }, create: { key: AI_PRICES_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

export async function saveIdrPerUsd(rate: number | null, by: string) {
  const value = rate === null ? "" : String(rate);
  await prisma.setting.upsert({ where: { key: IDR_PER_USD_KEY }, create: { key: IDR_PER_USD_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}

// Daily AI chat limits in rupiah (lib/ai/chat-rules.ts): a default for members and
// a figure per person. Admins set them in /admin and have no limit themselves.
const CHAT_CAPS_KEY = "chat_caps";

export async function chatCaps(): Promise<Caps> {
  if (!hasDashboardDb()) return parseCaps(null);
  return parseCaps((await setting(CHAT_CAPS_KEY))?.value ?? null);
}

export async function saveChatCaps(caps: Caps, by: string) {
  const value = JSON.stringify(caps);
  await prisma.setting.upsert({ where: { key: CHAT_CAPS_KEY }, create: { key: CHAT_CAPS_KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
}
