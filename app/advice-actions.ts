"use server";
// "Generate AI suggestions now" on the Next actions view: admins only
// (lib/access.ts), for when they cannot wait for the 10:05 / 17:05 KST cron.
// Same path as the cron (lib/kpi/advice-store.ts ensureAdvice), forced.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { latestRun } from "@/lib/kpi/run";
import { ensureAdvice } from "@/lib/kpi/advice-store";

export async function regenerateAdvice() {
  await requireRole("admin");
  const run = await latestRun().catch(() => null);
  const outcome = run?.source === "live"
    ? await ensureAdvice(run, { force: true }).catch((e) => { console.error("kpi: AI advice failed", e); return "failed" as const; })
    : "off";
  revalidatePath("/");
  redirect(`/?view=actions&ai=${outcome}`);
}
