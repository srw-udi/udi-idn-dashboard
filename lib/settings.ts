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
