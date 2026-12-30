// lib/sales/contact-store.ts — the contact directory in the dashboard database
// (Prisma). The rules live in lib/sales/contacts.ts.
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { contactsFromDeals, type ContactInput } from "./contacts";
import type { ListQuery } from "./list";
import { trackLeads } from "./store";
import { contactTracks, type Track } from "./track";
import { weekOf } from "./week";

/** What the week strip's choice (ListQuery.due) means as a filter. */
function dueWhere(due: string, today: string, end: string): Prisma.SalesContactWhereInput {
  switch (due) {
    case "": return {};
    case "late": return { followUpOn: { lt: today } };
    case "week": return { followUpOn: { gte: today, lte: end } };
    case "later": return { followUpOn: { gt: end } };
    case "nodate": return { followUpOn: null };
    case "noowner": return { ownerEmail: "" };
    default: return { followUpOn: due };
  }
}

const tracks = async () => {
  const [contacts, leads] = await Promise.all([prisma.salesContact.findMany({ select: { id: true, org: true, kind: true } }), trackLeads()]);
  return contactTracks(contacts, leads);
};
/** The menu a contact is on. */
export const contactTrack = async (id: string): Promise<Track> => (await tracks()).get(id) ?? "sales";

/** One page of a menu's agenda (soonest first), and the counts of the week strip. */
export async function contactList(q: ListQuery, today: string, mine: string | null, track: Track) {
  const ids = [...(await tracks())].flatMap(([id, t]) => (t === track ? [id] : []));
  const { end } = weekOf(today);
  const scope = {
    id: { in: ids },
    ...(q.archived ? { archivedAt: { not: null } } : { archivedAt: null }),
    ...(mine ? { ownerEmail: mine } : {}),
  } satisfies Prisma.SalesContactWhereInput;
  const where: Prisma.SalesContactWhereInput = { AND: [scope, dueWhere(q.due, today, end), q.q
    ? { OR: (["name", "org", "email", "ownerEmail"] as const).map((f) => ({ [f]: { contains: q.q, mode: "insensitive" as const } })) } : {}] };
  const [rows, total, dates, noOwner] = await Promise.all([
    prisma.salesContact.findMany({
      where, include: { notes: { where: { text: { not: "" } }, orderBy: { at: "desc" }, take: 1 } },
      orderBy: [{ followUpOn: { sort: "asc", nulls: "last" } }, { org: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.per, take: q.per,
    }),
    prisma.salesContact.count({ where }),
    prisma.salesContact.groupBy({ by: ["followUpOn"], where: scope, _count: { _all: true } }),
    prisma.salesContact.count({ where: { AND: [scope, { ownerEmail: "" }] } }),
  ]);
  const sum = (f: (d: string | null) => boolean) => dates.reduce((a, g) => a + (f(g.followUpOn) ? g._count._all : 0), 0);
  return {
    rows, total, noOwner,
    all: sum(() => true),
    late: sum((d) => !!d && d < today),
    week: sum((d) => !!d && d >= today && d <= end),
    later: sum((d) => !!d && d > end),
    noDate: sum((d) => !d),
    byDay: Object.fromEntries(dates.filter((g) => g.followUpOn).map((g) => [g.followUpOn!, g._count._all])) as Record<string, number>,
  };
}

/** Gives an owner to a contact that has none; someone else's choice is not replaced. */
export async function setOwner(id: string, ownerEmail: string, by: string): Promise<boolean> {
  return (await prisma.salesContact.updateMany({ where: { id, ownerEmail: "", archivedAt: null }, data: { ownerEmail, updatedBy: by } })).count > 0;
}

export const getContact = (id: string) =>
  prisma.salesContact.findUnique({ where: { id }, include: { notes: { orderBy: { at: "desc" }, take: 100 } } });

export async function createContact(c: ContactInput, by: string): Promise<string> {
  return (await prisma.salesContact.create({ data: { ...c, createdBy: by, updatedBy: by } })).id;
}

/** Saves an edit made on a page loaded at `version` (updatedAt then); "conflict" overwrites nothing. */
export async function updateContact(id: string, c: ContactInput, version: string, by: string): Promise<"ok" | "conflict" | "missing"> {
  const at = new Date(version);
  if (Number.isNaN(at.getTime())) return "conflict";
  const { count } = await prisma.salesContact.updateMany({ where: { id, updatedAt: at }, data: { ...c, updatedBy: by } });
  if (count) return "ok";
  return (await prisma.salesContact.count({ where: { id } })) ? "conflict" : "missing";
}

/** Logs a follow-up and sets the next date (null clears it). False when the contact is gone or archived. */
export async function logFollowUp(id: string, text: string, nextOn: string | null, by: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.salesContact.updateMany({ where: { id, archivedAt: null }, data: { followUpOn: nextOn, updatedBy: by } });
    if (!count) return false;
    await tx.salesContactNote.create({ data: { contactId: id, text, nextOn, by } });
    return true;
  });
}

export const setContactArchived = (id: string, archived: boolean, by: string) =>
  prisma.salesContact.updateMany({ where: { id }, data: { archivedAt: archived ? new Date() : null, updatedBy: by } });

/** Admins only: gone for good, with its follow-ups. */
export const deleteContact = (id: string) => prisma.salesContact.deleteMany({ where: { id } });

/** Copies the leads' contacts that the directory does not have yet; archived ones count as known. */
export async function takeFromDeals(members: readonly string[], by: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sales_contacts_take'))`;   // two clicks must not add everyone twice
    const [deals, existing] = await Promise.all([
      tx.salesDeal.findMany({
        where: { archivedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { pipeline: true, org: true, picEmail: true, contactName: true, contactRole: true, contactDept: true, contactEmail: true, contactWa: true },
      }),
      tx.salesContact.findMany({ select: { name: true, org: true, email: true, wa: true } }),
    ]);
    const { contacts } = contactsFromDeals(deals, existing, members);
    if (contacts.length) await tx.salesContact.createMany({ data: contacts.map((c) => ({ ...c, createdBy: by, updatedBy: by })) });
    return contacts.length;
  }, { timeout: 30_000 });
}
