// lib/settings.ts — reads and writes app settings: the dashboard database when
// DATABASE_URL is set, otherwise HIDDEN_TABS (env) or the defaults in lib/tabs.ts.
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { hiddenFromEnv, parseHidden, type ToggleableTab } from "@/lib/tabs";

const HIDDEN_TABS = "hidden_tabs";

export async function hiddenTabs(): Promise<ToggleableTab[]> {
  if (!hasDashboardDb()) return hiddenFromEnv({ HIDDEN_TABS: process.env.HIDDEN_TABS });
  const row = await prisma.setting.findUnique({ where: { key: HIDDEN_TABS } });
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

// The rupiah → KRW rate for the Global report (lib/sales/global.ts). Members
// (editors and admins) set it; null until someone does.
const KRW_RATE = "krw_per_idr";

export async function krwRate(): Promise<{ rate: number | null; by: string | null; at: Date | null }> {
  if (!hasDashboardDb()) return { rate: null, by: null, at: null };
  const row = await prisma.setting.findUnique({ where: { key: KRW_RATE } });
  const rate = row ? Number(row.value) : NaN;
  return Number.isFinite(rate) && rate > 0 ? { rate, by: row!.updatedBy, at: row!.updatedAt } : { rate: null, by: null, at: null };
}

export async function saveKrwRate(rate: number, by: string) {
  const value = String(rate);
  await prisma.setting.upsert({ where: { key: KRW_RATE }, create: { key: KRW_RATE, value, updatedBy: by }, update: { value, updatedBy: by } });
}
