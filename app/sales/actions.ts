"use server";
// Editing deals on /sales: editors and admins (lib/access.ts). Deleting is
// admin-only; editors archive instead. Every change lands in sales_events.
import { redirect } from "next/navigation";
import { refresh, revalidateTag } from "next/cache";
import { HQ_TAG } from "@/lib/sales/hq";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { STATUSES, isStatusId, parseDealForm, type FormField } from "@/lib/sales/deals";
import { addUpdate, createDeal, deleteDeal, setArchived, setPillar, setSchedule, setStatus, setTrack, trackLeads, updateDeal } from "@/lib/sales/store";
import { isTrack, listOf, trackHref, tracksOf } from "@/lib/sales/track";
import { DROP_REASONS } from "@/lib/sales/lead";
import { isPillar } from "@/lib/sales/pillars";
import { parseUpdate, type UpdateField } from "@/lib/sales/board";
import { memberName, planDay, todayJakarta } from "@/lib/sales/week";
import { parseDay, parseRate } from "@/lib/sales/global";
import { krwRate, saveKrwRate, salesWeekends } from "@/lib/settings";

export type DealFormState = { errors: FormField[]; conflict?: boolean; noDb?: boolean; values?: Record<string, string> };

const STATUS_IDS = STATUSES.map((s) => s.id);

const strings = (fd: FormData) =>
  Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

export async function saveDeal(_prev: DealFormState, fd: FormData): Promise<DealFormState> {
  const user = await requireRole("edit");
  const values = strings(fd);
  if (!hasDashboardDb()) return { errors: [], noDb: true, values };
  const parsed = parseDealForm(values, STATUS_IDS, (await listMembers()).map((m) => m.email));
  if (!parsed.ok) return { errors: parsed.errors, values };

  const { global: g } = parsed.deal;
  if (g.followUpOn) g.followUpOn = planDay(g.followUpOn, (await salesWeekends()).on);
  let id = values.id;
  const { rate } = await krwRate();
  if (id) {
    const r = await updateDeal(id, parsed.deal, values.version ?? "", user.email, rate);
    if (r === "conflict") return { errors: [], conflict: true, values };
    if (r === "missing") redirect("/sales");
  } else {
    id = await createDeal(parsed.deal, user.email, rate);
    if (values.track === "sales") await setTrack(id, "sales", user.email);   // added on the Sales menu, so it stays there
  }
  refresh();
  redirect(`/sales/${id}`);
}

/** The status menu in the deals table. */
export async function changeStatus(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  const statusId = String(fd.get("statusId") ?? "");
  if (id && statusId === "drop") redirect(`/sales/${id}?ask=drop`);   // a drop needs its reason: the account page asks
  if (hasDashboardDb() && id && isStatusId(statusId)) await setStatus(id, statusId, user.email);
  refresh();
}

/** A pillar for a lead that has none, on the Sales home page. */
export async function choosePillar(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? ""), pillar = fd.get("pillar");
  if (hasDashboardDb() && id && isPillar(pillar)) await setPillar(id, pillar, user.email);
  refresh();
}

/** The stage bar and the "More" menu of the account page. A drop needs a reason. */
export async function moveStage(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? ""), statusId = String(fd.get("statusId") ?? ""), reason = String(fd.get("reason") ?? "");
  if (!hasDashboardDb() || !id || !isStatusId(statusId)) redirect("/sales");
  if (statusId === "drop" && !(DROP_REASONS as readonly string[]).includes(reason)) redirect(`/sales/${id}?ask=drop&err=reason`);
  await setStatus(id, statusId, user.email, reason);
  refresh();
  redirect(`/sales/${id}`);
}

export async function archiveDeal(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id) await setArchived(id, fd.get("restore") !== "1", user.email);
  refresh();
  redirect(`/sales/${id}`);
}

export async function removeDeal(fd: FormData) {
  await requireRole("admin");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id && fd.get("confirm") === "1") {
    const list = trackHref(tracksOf(await trackLeads()).get(id) ?? "sales");
    await deleteDeal(id);
    refresh();
    redirect(list);
  }
  redirect(`/sales/${id}/edit?err=confirm`);
}

/** Moves a company to the other menu, from a list (back) or from its own page. */
export async function convertTrack(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? ""), track = String(fd.get("track") ?? "");
  const back = listOf(String(fd.get("back") ?? ""));
  if (!hasDashboardDb() || !id || !isTrack(track)) redirect(back ?? "/sales");
  await setTrack(id, track, user.email);
  refresh();
  if (!back) redirect(`/sales/${id}`);
  // the list it left says what moved; moved back to the list it is shown on, there is nothing to say
  redirect(back.split("?")[0] === trackHref(track) ? back : `${back}${back.includes("?") ? "&" : "?"}moved=${id}`);
}

/** The rupiah → KRW rate of the Global report: any member (editor or admin) may set it. */
export async function setKrwRate(fd: FormData) {
  const user = await requireRole("edit");
  const rate = parseRate(String(fd.get("rate") ?? ""));
  if (!hasDashboardDb()) redirect("/sales?view=global&err=no_db");
  if (rate === null) redirect("/sales?view=global&err=rate");
  await saveKrwRate(rate, user.email);
  refresh();
  redirect("/sales?view=global&ok=rate");
}

/** Saves the next contact date and PIC of one lead; false when either is not valid. */
async function schedule(fd: FormData, by: string): Promise<boolean> {
  const id = String(fd.get("id") ?? "");
  const day = String(fd.get("followUpOn") ?? "").trim();
  const picked = day ? parseDay(day) : null;
  const followUpOn = picked ? planDay(picked, (await salesWeekends()).on) : picked;
  const pic = String(fd.get("pic") ?? "").trim().toLowerCase();
  const members = (await listMembers()).map((m) => m.email);
  const keep = pic.startsWith("text:") ? { email: "", name: pic.slice(5) } : null;
  if (!hasDashboardDb() || !id || (day && !followUpOn) || (pic && !keep && !members.includes(pic))) return false;
  await setSchedule(id, followUpOn, keep ?? (pic ? { email: pic, name: memberName(pic) } : { email: "", name: "" }), by);
  return true;
}

/** The plan page (members only). */
export async function scheduleLead(fd: FormData) {
  const user = await requireRole("edit");
  const back = listOf(String(fd.get("back") ?? "")) ?? "/sales?view=plan";
  if (!await schedule(fd, user.email)) redirect(`${back}${back.includes("?") ? "&" : "?"}err=schedule`);
  refresh();
  redirect(back);
}

/** The same from the Non-Sales home page, which stays where it is. */
export async function assignLead(fd: FormData): Promise<boolean> {
  const user = await requireRole("edit");
  const ok = await schedule(fd, user.email);
  if (ok) refresh();
  return ok;
}

export type UpdateState = { ok: true; nextOn: string | null } | { ok: false; errors: UpdateField[]; reason?: "no_db" | "missing" };

/** "Add update": what happened, the next step and the next date, from any Sales screen. */
export async function saveUpdate(fd: FormData): Promise<UpdateState> {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return { ok: false, errors: [], reason: "no_db" };
  const parsed = parseUpdate(strings(fd), todayJakarta(), (await salesWeekends()).on);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  if (await addUpdate(String(fd.get("id") ?? ""), parsed.update, user.email) === "missing") return { ok: false, errors: [], reason: "missing" };
  refresh();
  return { ok: true, nextOn: parsed.update.nextOn };
}

/** "Reload from HQ's sheet": drops the cached tab so the next view reads it again. Members only. */
export async function reloadHq() {
  await requireRole("edit");
  revalidateTag(HQ_TAG, { expire: 0 });
  refresh();
  redirect("/sales?view=global&ok=reloaded");
}
