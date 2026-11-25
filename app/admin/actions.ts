"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { checkMemberChange, normalizeEmail } from "@/lib/access";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { hiddenTabs, saveAiPrice, saveHiddenTabs, saveIdrPerUsd, saveTrackedCampaignCodes } from "@/lib/settings";
import { parsePriceForm, parseRate } from "@/lib/ai/usage";
import { pickTracked } from "@/lib/kpi/campaigns";
import { campaignLinks } from "@/lib/launchpad/api";
import { canToggleTabs, checkTabChange, isToggleableTab, toggleTab } from "@/lib/tabs";

const done = (q: string) => {
  revalidatePath("/admin");
  redirect(`/admin?${q}`);
};

/** Add a member or change their role. role = editor | admin. */
export async function saveMember(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const role = String(formData.get("role") ?? "");
  if (role !== "editor" && role !== "admin") return done("err=bad_role");
  const err = checkMemberChange(await listMembers(), { email, role }, actor.email);
  if (err) return done(`err=${err}`);
  await prisma.member.upsert({
    where: { email },
    create: { email, role, addedBy: actor.email },
    update: { role },
  });
  done("ok=1");
}

/** Remove a member: they go back to viewer. */
export async function removeMember(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const err = checkMemberChange(await listMembers(), { email, role: null }, actor.email);
  if (err) return done(`err=${err}`);
  await prisma.member.deleteMany({ where: { email } });
  done("ok=1");
}

/** Show or hide one tab of /tabs. Only sandy@udimpact.ai (lib/tabs.ts). */
export async function setTabHidden(formData: FormData) {
  const actor = await requireRole("admin");
  if (!canToggleTabs(actor.email)) return done("err=tabs_owner");
  if (!hasDashboardDb()) return done("err=no_db");
  const tab = String(formData.get("tab") ?? "");
  if (!isToggleableTab(tab)) return done("err=bad_tab");
  const hidden = await hiddenTabs();
  const hide = formData.get("hide") === "1";
  const err = checkTabChange(hidden, tab, hide);
  if (err) return done(`err=${err}`);
  await saveHiddenTabs(toggleTab(hidden, tab, hide), actor.email);
  revalidatePath("/", "layout");   // tab row and the draft
  done("ok=1");
}

/** The campaign links with a funnel on the Action AI overview. Admins; only codes the Launchpad API knows. */
export async function saveTrackedCampaigns(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const links = await campaignLinks();
  if (links.state !== "ok") return done("err=no_links");
  const ticked = formData.getAll("code").filter((v): v is string => typeof v === "string");
  await saveTrackedCampaignCodes(pickTracked(ticked, links.list), actor.email);
  revalidatePath("/");
  done("ok=campaigns#campaigns");
}

/** One model's AI price (USD per million tokens), or blank to remove it. Admins. */
export async function saveAiPriceRow(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const v = (k: string) => String(formData.get(k) ?? "");
  const r = parsePriceForm({ model: v("model"), input: v("input"), cached: v("cached"), output: v("output") });
  if (!r.ok) return done("err=bad_price#ai-usage");
  await saveAiPrice(r.model, r.price, actor.email);
  done("ok=ai#ai-usage");
}

/** Rupiah per USD for the AI cost, or blank to show USD only. Admins. */
export async function saveAiRate(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const raw = String(formData.get("rate") ?? "").trim();
  const rate = parseRate(raw);
  if (raw && rate === null) return done("err=bad_price#ai-usage");
  await saveIdrPerUsd(rate, actor.email);
  done("ok=ai#ai-usage");
}
