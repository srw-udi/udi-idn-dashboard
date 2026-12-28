"use server";
// Editing deals on /sales: editors and admins (lib/access.ts). Deleting is
// admin-only; editors archive instead. Every change lands in sales_events.
import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { HQ_TAG } from "@/lib/sales/hq";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { STATUSES, isStatusId, parseDealForm, type FormField } from "@/lib/sales/deals";
import { addUpdate, createDeal, deleteDeal, setArchived, setSchedule, setStatus, updateDeal } from "@/lib/sales/store";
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

  const id = values.id;
  const { rate } = await krwRate();
  if (id) {
    const r = await updateDeal(id, parsed.deal, values.version ?? "", user.email, rate);
    if (r === "conflict") return { errors: [], conflict: true, values };
    if (r === "missing") redirect("/sales");
  } else {
    await createDeal(parsed.deal, user.email, rate);
  }
  revalidatePath("/sales");
  redirect(`/sales${parsed.deal.pipeline === "clients" ? "" : `?p=${parsed.deal.pipeline}`}`);
}

/** The status menu in the deals table. */
export async function changeStatus(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  const statusId = String(fd.get("statusId") ?? "");
  if (hasDashboardDb() && id && isStatusId(statusId)) await setStatus(id, statusId, user.email);
  revalidatePath("/sales");
}

export async function archiveDeal(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id) await setArchived(id, fd.get("restore") !== "1", user.email);
  revalidatePath("/sales");
  redirect(`/sales/${id}`);
}

export async function removeDeal(fd: FormData) {
  await requireRole("admin");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id && fd.get("confirm") === "1") {
    await deleteDeal(id);
    revalidatePath("/sales");
    redirect("/sales");
  }
  redirect(`/sales/${id}?err=confirm`);
}

/** The rupiah → KRW rate of the Global report: any member (editor or admin) may set it. */
export async function setKrwRate(fd: FormData) {
  const user = await requireRole("edit");
  const rate = parseRate(String(fd.get("rate") ?? ""));
  if (!hasDashboardDb()) redirect("/sales?view=global&err=no_db");
  if (rate === null) redirect("/sales?view=global&err=rate");
  await saveKrwRate(rate, user.email);
  revalidatePath("/sales");
  redirect("/sales?view=global&ok=rate");
}

/** The plan page: next contact date and PIC for one lead (members only). */
export async function scheduleLead(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  const day = String(fd.get("followUpOn") ?? "").trim();
  const picked = day ? parseDay(day) : null;
  const followUpOn = picked ? planDay(picked, (await salesWeekends()).on) : picked;
  const pic = String(fd.get("pic") ?? "").trim().toLowerCase();
  const raw = String(fd.get("back") ?? "");
  const back = raw.startsWith("/sales") && !raw.startsWith("//") ? raw : "/sales?view=plan";   // only back to this tab
  const members = (await listMembers()).map((m) => m.email);
  const keep = pic.startsWith("text:") ? { email: "", name: pic.slice(5) } : null;
  if (!hasDashboardDb() || !id || (day && !followUpOn) || (pic && !keep && !members.includes(pic))) redirect(`${back}${back.includes("?") ? "&" : "?"}err=schedule`);
  await setSchedule(id, followUpOn, keep ?? (pic ? { email: pic, name: memberName(pic) } : { email: "", name: "" }), user.email);
  revalidatePath("/sales");
  redirect(back);
}

export type UpdateState = { ok: true; nextOn: string | null } | { ok: false; errors: UpdateField[]; reason?: "no_db" | "missing" };

/** "Add update": what happened, the next step and the next date, from any Sales screen. */
export async function saveUpdate(fd: FormData): Promise<UpdateState> {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) return { ok: false, errors: [], reason: "no_db" };
  const parsed = parseUpdate(strings(fd), todayJakarta(), (await salesWeekends()).on);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  if (await addUpdate(String(fd.get("id") ?? ""), parsed.update, user.email) === "missing") return { ok: false, errors: [], reason: "missing" };
  revalidatePath("/sales", "layout");
  return { ok: true, nextOn: parsed.update.nextOn };
}

/** "Reload from HQ's sheet": drops the cached tab so the next view reads it again. Members only. */
export async function reloadHq() {
  await requireRole("edit");
  revalidateTag(HQ_TAG, { expire: 0 });
  revalidatePath("/sales");
  redirect("/sales?view=global&ok=reloaded");
}
