// lib/sales/contacts.ts — the contact directory of Sales: people, apart from
// the leads (an upload replaces every lead, never a contact). Each contact has
// one owner, a member, and a next follow-up date. Pure.
import { parseDay } from "./global";
import { weekOf } from "./week";

/** Revenue = clients and tenders; non-revenue = strategic partnerships. */
export const CONTACT_KINDS = ["revenue", "non_revenue"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const isContactKind = (v: string): v is ContactKind => (CONTACT_KINDS as readonly string[]).includes(v);

export type ContactInput = { name: string; org: string; role: string; dept: string; email: string; wa: string; kind: ContactKind; ownerEmail: string };
export type ContactField = "name" | "kind" | "owner" | "email";

const one = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** What a member typed → a contact, or the fields to fix. members = who may own one. */
export function parseContactForm(f: Record<string, string | undefined>, members: readonly string[]):
  { ok: true; contact: ContactInput } | { ok: false; errors: ContactField[] } {
  const errors: ContactField[] = [];
  const name = one(f.name), kind = one(f.kind), owner = one(f.owner).toLowerCase(), email = one(f.email);
  if (!name) errors.push("name");
  if (!isContactKind(kind)) errors.push("kind");
  if (owner && !members.some((m) => m.toLowerCase() === owner)) errors.push("owner");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("email");
  if (errors.length || !isContactKind(kind)) return { ok: false, errors };
  return { ok: true, contact: { name, org: one(f.org), role: one(f.role), dept: one(f.dept), email, wa: one(f.wa), kind, ownerEmail: owner } };
}

export const MAX_NOTE = 2000;

/** 2027-02-31 is not a day. */
function isRealDay(d: string): boolean {
  const t = Date.parse(d + "T00:00:00Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

/** A follow-up: what happened and when to follow up next (none = nothing planned). */
export function parseFollowUp(f: { text?: string; nextOn?: string }, today: string):
  { ok: true; text: string; nextOn: string | null } | { ok: false; error: "empty" | "date" } {
  const text = (f.text ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_NOTE);
  const raw = (f.nextOn ?? "").trim();
  const nextOn = raw ? parseDay(raw) : null;
  if (raw && (!nextOn || !isRealDay(nextOn) || nextOn < today)) return { ok: false, error: "date" };
  if (!text && !nextOn) return { ok: false, error: "empty" };
  return { ok: true, text, nextOn: nextOn ?? null };
}

// ---- taking contacts from the leads ------------------------------------------

export type DealContact = {
  pipeline: string; org: string; picEmail: string;
  contactName: string; contactRole: string; contactDept: string; contactEmail: string; contactWa: string;
};
type Identity = { name: string; org: string; email: string; wa: string };

const MIN_DIGITS = 8;

/** What makes two entries the same person: e-mail, phone number, or name at an organization. */
export function contactKeys(c: Identity): string[] {
  const keys: string[] = [];
  const email = one(c.email).toLowerCase();
  if (email) keys.push(`e:${email}`);
  const digits = c.wa.replace(/\D/g, "").replace(/^0/, "62");
  if (digits.length >= MIN_DIGITS) keys.push(`w:${digits}`);
  const name = one(c.name).toLowerCase();
  if (name) keys.push(`n:${name}|${one(c.org).toLowerCase()}`);
  return keys;
}

/** The leads' contacts that the directory does not have yet. The PIC becomes the owner when that is a member. */
export function contactsFromDeals(deals: readonly DealContact[], existing: readonly Identity[], members: readonly string[]): { contacts: ContactInput[] } {
  const seen = new Set(existing.flatMap(contactKeys));
  const owners = new Set(members.map((m) => m.toLowerCase()));
  const contacts: ContactInput[] = [];
  for (const d of deals) {
    const email = one(d.contactEmail), wa = one(d.contactWa);
    const name = one(d.contactName) || email || wa;
    if (!name) continue;
    const c: ContactInput = {
      name, org: one(d.org), role: one(d.contactRole), dept: one(d.contactDept), email, wa,
      kind: d.pipeline === "partners" ? "non_revenue" : "revenue",
      ownerEmail: owners.has(d.picEmail.toLowerCase()) ? d.picEmail.toLowerCase() : "",
    };
    const keys = contactKeys(c);
    const known = keys.some((k) => seen.has(k));
    keys.forEach((k) => seen.add(k));
    if (!known) contacts.push(c);
  }
  return { contacts };
}

// ---- the agenda ----------------------------------------------------------------

/** What the week strip filters on: a group, contacts without an owner, or one day (YYYY-MM-DD). */
export const isDue = (v: string) => /^(late|week|later|nodate|noowner|\d{4}-\d{2}-\d{2})$/.test(v);

/** The heading a contact is listed under: "late", its day when that is this week, "later" or "nodate". */
export function agendaGroup(followUpOn: string | null, today: string): string {
  if (!followUpOn) return "nodate";
  if (followUpOn < today) return "late";
  return followUpOn <= weekOf(today).end ? followUpOn : "later";
}

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** A weekend day moves to the Monday after it. */
function workday(t: number): string {
  const d = new Date(t).getUTCDay();
  return iso(t + (d === 6 ? 2 : d === 0 ? 1 : 0) * DAY);
}

export type QuickDate = "tomorrow" | "days3" | "week" | "weeks2" | "month";

/** The one-tap dates of the follow-up form; a day already offered is left out. */
export function quickDates(today: string): [QuickDate, string][] {
  const t = Date.parse(today + "T00:00:00Z");
  const d = new Date(t);
  const lastOfNext = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
  const month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), lastOfNext));
  const all: [QuickDate, string][] = [["tomorrow", workday(t + DAY)], ["days3", workday(t + 3 * DAY)], ["week", workday(t + 7 * DAY)], ["weeks2", workday(t + 14 * DAY)], ["month", workday(month)]];
  return all.filter(([, day], i) => all.findIndex(([, x]) => x === day) === i);
}
