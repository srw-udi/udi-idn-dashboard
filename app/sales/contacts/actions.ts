"use server";
// The contact directory: editors and admins add, edit, follow up and archive;
// deleting for good is admin-only (lib/access.ts).
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { salesWeekends } from "@/lib/settings";
import { parseContactForm, parseFollowUp, type ContactField } from "@/lib/sales/contacts";
import { listOf as trackList, trackHref } from "@/lib/sales/track";
import { contactTrack, createContact, deleteContact, logFollowUp, setContactArchived, setOwner, takeFromDeals, updateContact } from "@/lib/sales/contact-store";
import { syncContactEvent } from "@/lib/sales/contact-calendar";
import { todayJakarta } from "@/lib/sales/week";

export type ContactFormState = { errors: ContactField[]; conflict?: boolean; noDb?: boolean; values?: Record<string, string> };

const LIST = "/sales?view=contacts";
const strings = (fd: FormData) =>
  Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const memberEmails = async () => (await listMembers()).map((m) => m.email);

export async function saveContact(_prev: ContactFormState, fd: FormData): Promise<ContactFormState> {
  const user = await requireRole("edit");
  const values = strings(fd);
  if (!hasDashboardDb()) return { errors: [], noDb: true, values };
  const parsed = parseContactForm(values, await memberEmails());
  if (!parsed.ok) return { errors: parsed.errors, values };
  let id = values.id;
  if (id) {
    const r = await updateContact(id, parsed.contact, values.version ?? "", user.email);
    if (r === "conflict") return { errors: [], conflict: true, values };
    if (r === "missing") redirect(LIST);
  } else {
    id = await createContact(parsed.contact, user.email);
  }
  await syncContactEvent(id);   // after the save: a calendar error never loses it
  refresh();
  redirect(`/sales/contacts/${id}?ok=1`);
}

/** Only back to the contacts list, never to another address. */
const listOf = (raw: string | undefined) => { const to = trackList(raw); return to && new URLSearchParams(to.split("?")[1]).get("view") === "contacts" ? to : null; };

/** From the list (back = that list) or from the contact's page. */
export async function followUpContact(fd: FormData) {
  const user = await requireRole("edit");
  const { id = "", text, nextOn, back } = strings(fd);
  if (!hasDashboardDb() || !id) redirect(LIST);
  const list = listOf(back), page = `/sales/contacts/${encodeURIComponent(id)}`;
  const f = parseFollowUp({ text, nextOn }, todayJakarta(), (await salesWeekends()).on);
  if (!f.ok) redirect(list ? `${list}&err=${f.error}` : `${page}?err=${f.error}`);
  if (!(await logFollowUp(id, f.text, f.nextOn, user.email))) redirect(LIST);
  await syncContactEvent(id);
  refresh();
  redirect(list ? `${list}&saved=${f.nextOn ?? "none"}` : `${page}?ok=1`);
}

/** The owner menu on a contact that has none. */
export async function assignOwner(fd: FormData) {
  const user = await requireRole("edit");
  const { id = "", owner = "", back } = strings(fd);
  const list = listOf(back) ?? LIST;
  if (hasDashboardDb() && id && (await memberEmails()).includes(owner) && (await setOwner(id, owner, user.email))) await syncContactEvent(id);
  refresh();
  redirect(list);
}

export async function archiveContact(fd: FormData) {
  const user = await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  if (hasDashboardDb() && id) {
    await setContactArchived(id, fd.get("restore") !== "1", user.email);
    await syncContactEvent(id);
  }
  refresh();
  redirect(`/sales/contacts/${encodeURIComponent(id)}`);
}

export async function removeContact(fd: FormData) {
  await requireRole("admin");
  const id = String(fd.get("id") ?? "");
  if (!hasDashboardDb() || !id || fd.get("confirm") !== "1") redirect(`/sales/contacts/${encodeURIComponent(id)}?err=confirm`);
  // the event first: once the contact is gone nobody could take it off the calendars
  if ((await syncContactEvent(id, true)) === "failed") redirect(`/sales/contacts/${encodeURIComponent(id)}?err=calendar`);
  const list = `${trackHref(await contactTrack(id))}?view=contacts`;
  await deleteContact(id);
  refresh();
  redirect(list);
}

/** Copies the leads' contacts the directory does not have yet. Leads stay as they are. */
export async function takeContacts(fd: FormData) {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) redirect(LIST);
  const n = await takeFromDeals(await memberEmails(), user.email);
  refresh();
  redirect(`${trackList(String(fd.get("back") ?? "")) === "/non-sales" ? "/non-sales?view=contacts" : LIST}&taken=${n}`);
}

/** "Put it on the calendars": after a calendar error, or for a date set before the calendar was connected. */
export async function retryContactEvent(fd: FormData) {
  await requireRole("edit");
  const id = String(fd.get("id") ?? "");
  if (!hasDashboardDb() || !id) redirect(LIST);
  await syncContactEvent(id);
  refresh();
  redirect(`/sales/contacts/${encodeURIComponent(id)}`);
}
