"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { checkMemberChange, normalizeEmail } from "@/lib/access";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { chatCaps, hiddenTabs, saveAiPrice, saveChatCaps, saveHiddenTabs, saveIdrPerUsd, saveTopTabs, saveTrackedCampaignCodes, topTabs } from "@/lib/settings";
import { parsePriceForm, parseRate } from "@/lib/ai/usage";
import { GUEST_THREADS, MAX_THREADS, parseCapForm, parseKeepForm } from "@/lib/ai/chat-rules";
import { pickTracked } from "@/lib/kpi/campaigns";
import { campaignLinks } from "@/lib/launchpad/api";
import { ALL_TABS, canToggleTabs, checkTabChange, isToggleableTab, parseTopTabs, toggleTab, type ToggleableTab } from "@/lib/tabs";
import { TAB_LANGS, applyTranslation, moveTab, renameTab, typedLang, type TabLang } from "@/lib/tab-names";
import { canTranslate, translateTabName } from "@/lib/sales/translate";
import { translator, type Key } from "@/lib/i18n";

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

// ---- the tab bar's order and names (sandy@ only, like showing and hiding) ----

const tabsDone = (q: string) => { revalidatePath("/", "layout"); redirect(`/admin?${q}#tabs`); };

async function tabOwner() {
  const actor = await requireRole("admin");
  return canToggleTabs(actor.email) && hasDashboardDb() ? actor : null;
}

const topTabOf = (fd: FormData): ToggleableTab | null => { const t = String(fd.get("tab") ?? ""); return isToggleableTab(t) ? t : null; };

export async function moveTopTab(formData: FormData) {
  const actor = await tabOwner();
  const tab = topTabOf(formData);
  if (!actor || !tab) return tabsDone("err=tabs_owner");
  await saveTopTabs(moveTab(await topTabs(), tab, formData.get("dir") === "up" ? -1 : 1), actor.email);
  tabsDone("ok=1");
}

export async function renameTopTab(formData: FormData) {
  const actor = await tabOwner();
  const tab = topTabOf(formData);
  const lang = String(formData.get("lang") ?? "");
  if (!actor || !tab || !(TAB_LANGS as readonly string[]).includes(lang)) return tabsDone("err=tabs_owner");
  await saveTopTabs(renameTab(await topTabs(), tab, lang as TabLang, String(formData.get("name") ?? "")), actor.email);
  tabsDone("ok=1");
}

/** Fill the languages waiting for a translation with AI (lib/sales/translate.ts). */
export async function translateTopTabs() {
  const actor = await tabOwner();
  if (!actor) return tabsDone("err=tabs_owner");
  if (!canTranslate()) return tabsDone("err=no_ai");
  let tabs = await topTabs();
  const builtIn = Object.fromEntries(TAB_LANGS.map((l) => [l, translator(l)])) as Record<TabLang, ReturnType<typeof translator>>;
  const key = (tab: ToggleableTab): Key => (tab === "kpi" ? "nav.kpi" : (`tab.${tab}` as Key));
  try {
    for (const tab of ALL_TABS.filter((t) => tabs.stale[t])) {
      const from = typedLang(tabs, tab);
      if (!from) continue;
      const context = Object.fromEntries(TAB_LANGS.map((l) => [l, builtIn[l](key(tab))])) as Record<TabLang, string>;
      tabs = applyTranslation(tabs, tab, await translateTabName(tabs.names[tab]![from]!, from, context));
    }
  } catch (e) {
    console.error("tab bar: translation failed", e);
    await saveTopTabs(tabs, actor.email);   // keep the tabs already translated
    return tabsDone("err=translate");
  }
  await saveTopTabs(tabs, actor.email);
  tabsDone("ok=translated");
}

/** Back to the built-in order and names; hidden tabs stay hidden. */
export async function resetTopTabs() {
  const actor = await tabOwner();
  if (!actor) return tabsDone("err=tabs_owner");
  await saveTopTabs(parseTopTabs(null), actor.email);
  tabsDone("ok=1");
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

/** The daily AI chat limit in rupiah: the default for members (email blank) or one person's (blank = back to the default). Admins. */
export async function saveChatCap(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const r = parseCapForm(String(formData.get("idr") ?? ""));
  if (!r.ok) return done("err=bad_cap#chat-caps");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const caps = await chatCaps();
  if (!email) caps.defaultIdr = r.idr;
  else if (!(await listMembers()).some((m) => normalizeEmail(m.email) === email)) return done("err=bad_cap#chat-caps");
  else if (r.idr === null) delete caps.people[email];
  else caps.people[email] = r.idr;
  await saveChatCaps(caps, actor.email);
  done("ok=caps#chat-caps");
}

/** Guests (viewers) and the chat: on or off, their daily limit (blank = the members' default), and how many chats members and guests keep (blank = 5 / 3). Admins. */
export async function saveChatGuests(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const cap = parseCapForm(String(formData.get("guestIdr") ?? ""));
  if (!cap.ok) return done("err=bad_cap#chat-caps");
  const km = parseKeepForm(String(formData.get("keepMember") ?? ""));
  const kg = parseKeepForm(String(formData.get("keepGuest") ?? ""));
  if (!km.ok || !kg.ok) return done("err=bad_keep#chat-caps");
  const caps = await chatCaps();
  caps.guestsOn = formData.get("guestsOn") === "on";
  caps.guestIdr = cap.idr;
  caps.keepMember = km.n ?? MAX_THREADS;
  caps.keepGuest = kg.n ?? GUEST_THREADS;
  await saveChatCaps(caps, actor.email);
  done("ok=caps#chat-caps");
}
