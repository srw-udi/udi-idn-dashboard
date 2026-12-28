"use server";
// The Sales settings: members move and rename the tabs (an admin translates a
// new name with AI, lib/sales/translate.ts), hide cards and set HQ's targets.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { translator, type Key } from "@/lib/i18n";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { salesCards, salesTabs, saveSalesCards, saveSalesLeader, saveSalesTabs, saveSalesTargets, saveSalesUploadEvery, saveSalesWeekends } from "@/lib/settings";
import { parseEveryForm } from "@/lib/sales/freshness";
import { SALES_CARDS, parseTargetsForm, toggleCard, type SalesCard } from "@/lib/sales/prefs";
import { SALES_TABS, TAB_LANGS, applyTranslation, moveTab, parseSalesTabs, renameTab, setMembersOnly, type SalesTab, type TabLang } from "@/lib/sales/tabs";
import { canTranslate, translateTabName } from "@/lib/sales/translate";

const back = (q = "") => { revalidatePath("/sales", "layout"); redirect(`/sales/settings${q}`); };
const tabOf = (fd: FormData) => { const t = String(fd.get("tab") ?? ""); return (SALES_TABS as readonly string[]).includes(t) ? (t as SalesTab) : null; };

export async function moveSalesTab(fd: FormData) {
  const user = await requireRole("edit");
  const tab = tabOf(fd);
  if (!hasDashboardDb() || !tab) return back("?err=save");
  const { tabs } = await salesTabs();
  await saveSalesTabs(moveTab(tabs, tab, fd.get("dir") === "up" ? -1 : 1), user.email);
  back();
}

export async function renameSalesTab(fd: FormData) {
  const user = await requireRole("edit");
  const tab = tabOf(fd);
  const lang = String(fd.get("lang") ?? "");
  if (!hasDashboardDb() || !tab || !(TAB_LANGS as readonly string[]).includes(lang)) return back("?err=save");
  const { tabs } = await salesTabs();
  await saveSalesTabs(renameTab(tabs, tab, lang as TabLang, String(fd.get("name") ?? "")), user.email);
  back("?ok=1");
}

const BUILT_IN: Record<SalesTab, Key> = {
  week: "sales.view.week", plan: "sales.view.plan", contacts: "sales.view.contacts", clients: "sales.p.clients", partners: "sales.p.partners", rfps: "sales.p.rfps", global: "sales.view.global",
};

/** Admins: fill the languages waiting for a translation, for one tab or all of them. */
export async function translateSalesTabs(fd: FormData) {
  const user = await requireRole("admin");
  if (!hasDashboardDb() || !canTranslate()) return back("?err=no_ai");
  const only = tabOf(fd);
  let { tabs } = await salesTabs();
  const waiting = (Object.keys(tabs.stale) as SalesTab[]).filter((t) => !only || t === only);
  const builtIn = Object.fromEntries(TAB_LANGS.map((l) => [l, translator(l)])) as Record<TabLang, ReturnType<typeof translator>>;
  try {
    for (const tab of waiting) {
      const from = TAB_LANGS.find((l) => tabs.names[tab]?.[l] && !tabs.stale[tab]?.includes(l));
      if (!from) continue;
      const context = Object.fromEntries(TAB_LANGS.map((l) => [l, builtIn[l](BUILT_IN[tab])])) as Record<TabLang, string>;
      tabs = applyTranslation(tabs, tab, await translateTabName(tabs.names[tab]![from]!, from, context));
    }
  } catch (e) {
    console.error("sales tabs: translation failed", e);
    await saveSalesTabs(tabs, user.email);   // keep the tabs already translated
    return back("?err=translate");
  }
  await saveSalesTabs(tabs, user.email);
  back("?ok=translated");
}

/** Back to the built-in order and names; who sees each tab stays as members set it. */
export async function resetSalesTabs() {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return back("?err=save");
  const { tabs } = await salesTabs();
  await saveSalesTabs({ ...parseSalesTabs(null), membersOnly: tabs.membersOnly }, user.email);
  back("?ok=1");
}

/** Who sees a tab: members only, or also HQ's viewers. */
export async function setSalesTabAudience(fd: FormData) {
  const user = await requireRole("edit");
  const tab = tabOf(fd);
  if (!hasDashboardDb() || !tab) return back("?err=save");
  const { tabs } = await salesTabs();
  await saveSalesTabs(setMembersOnly(tabs, tab, fd.get("only") === "1"), user.email);
  back("?ok=1");
}


/** Hide or show one card on the Sales tab, for everyone. */
export async function setSalesCard(fd: FormData) {
  const user = await requireRole("edit");
  const card = String(fd.get("card") ?? "");
  if (!hasDashboardDb() || !(SALES_CARDS as readonly string[]).includes(card)) return back("?err=save#cards");
  await saveSalesCards(toggleCard(await salesCards(), card as SalesCard, fd.get("hide") === "1"), user.email);
  back("?ok=1#cards");
}

/** HQ's targets, for the Global report's cards. */
export async function setSalesTargets(fd: FormData) {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return back("?err=save#targets");
  const parsed = parseTargetsForm(Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)])));
  if (!parsed.ok) return back(`?err=targets&bad=${parsed.errors.join(",")}#targets`);
  await saveSalesTargets(parsed.targets, user.email);
  back("?ok=targets#targets");
}

/** How often the sheet is expected to be uploaded (days; blank = 7). Shown on every Sales tab next to the latest upload. */
export async function setSalesUploadEvery(fd: FormData) {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return back("?err=save#upload");
  const r = parseEveryForm(String(fd.get("days") ?? ""));
  if (!r.ok) return back("?err=upload#upload");
  await saveSalesUploadEvery(r.days, user.email);
  back("?ok=upload#upload");
}

/** Follow-ups from Monday to Friday, or every day. */
export async function setSalesWeekends(fd: FormData) {
  const user = await requireRole("edit");
  const v = String(fd.get("weekends") ?? "");
  if (!hasDashboardDb() || (v !== "0" && v !== "1")) return back("?err=save#days");
  await saveSalesWeekends(v === "1", user.email);
  back("?ok=days#days");
}

/** The leader invited to every contact follow-up beside its owner: a member, or nobody. */
export async function setSalesLeader(fd: FormData) {
  const user = await requireRole("edit");
  const email = String(fd.get("leader") ?? "").trim().toLowerCase();
  if (!hasDashboardDb() || (email && !(await listMembers()).some((m) => m.email === email))) return back("?err=leader#leader");
  await saveSalesLeader(email, user.email);
  back("?ok=leader#leader");
}
