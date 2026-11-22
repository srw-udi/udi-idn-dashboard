// lib/sales/store.ts — sales deals in the dashboard database (Prisma). The rules
// live in lib/sales/deals.ts; this file only reads and writes, and writes every
// change to sales_events in the same transaction.
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { changedFields, toDeal, type DealRow, type StoredDeal } from "./deals";
import type { SalesData } from "./parse";

export type SalesDealView = ReturnType<typeof toDeal> & { archived: boolean };

const json = (v: unknown) => v as Prisma.InputJsonValue;

export async function listDeals(opts: { archived?: boolean } = {}): Promise<SalesDealView[]> {
  const rows = await prisma.salesDeal.findMany({
    where: opts.archived ? {} : { archivedAt: null },
    orderBy: [{ sourceRow: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({ ...toDeal(r as StoredDeal), archived: !!r.archivedAt }));
}

export async function getDeal(id: string) {
  const r = await prisma.salesDeal.findUnique({ where: { id }, include: { events: { orderBy: { at: "desc" }, take: 50 } } });
  return r && { deal: { ...toDeal(r as StoredDeal), archived: !!r.archivedAt }, row: r, events: r.events };
}

export const countDeals = () => prisma.salesDeal.count();

type FormDeal = Omit<DealRow, "picEmail" | "sourceRow">;

export async function createDeal(d: FormDeal, by: string): Promise<string> {
  const deal = await prisma.salesDeal.create({
    data: { ...d, details: json(d.details), links: json(d.links), createdBy: by, updatedBy: by,
      events: { create: { kind: "created", toStatus: d.statusId, by } } },
  });
  return deal.id;
}

export type UpdateResult = "ok" | "conflict" | "missing" | "unchanged";

/**
 * Saves an edit made on a page loaded at `version` (the deal's updatedAt then).
 * "conflict" when someone saved the deal in between: nothing is overwritten.
 */
export async function updateDeal(id: string, d: FormDeal, version: string, by: string): Promise<UpdateResult> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    if (before.updatedAt.toISOString() !== version) return "conflict";
    const prev = { ...before, pipeline: before.pipeline, details: before.details, links: before.links } as unknown as DealRow;
    const fields = changedFields(prev, { ...prev, ...d });
    if (fields.length === 0) return "unchanged";
    const picEmail = d.picName === before.picName ? before.picEmail : "";
    await tx.salesDeal.update({ where: { id }, data: { ...d, picEmail, details: json(d.details), links: json(d.links), updatedBy: by } });
    const status = fields.includes("statusId");
    await tx.salesEvent.create({ data: {
      dealId: id, by, kind: status ? "status" : "edited",
      fromStatus: status ? before.statusId : null, toStatus: status ? d.statusId : null,
      fields: fields.filter((f) => f !== "statusId"),
    } });
    return "ok";
  });
}

/** The quick status change in the deals table. */
export async function setStatus(id: string, statusId: string, by: string): Promise<UpdateResult> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    if (before.statusId === statusId) return "unchanged";
    await tx.salesDeal.update({ where: { id }, data: { statusId, updatedBy: by } });
    await tx.salesEvent.create({ data: { dealId: id, by, kind: "status", fromStatus: before.statusId, toStatus: statusId } });
    return "ok";
  });
}

export async function setArchived(id: string, archived: boolean, by: string) {
  await prisma.$transaction([
    prisma.salesDeal.update({ where: { id }, data: { archivedAt: archived ? new Date() : null, updatedBy: by } }),
    prisma.salesEvent.create({ data: { dealId: id, by, kind: archived ? "archived" : "restored" } }),
  ]);
}

/** Admins only: gone for good, with its history. */
export const deleteDeal = (id: string) => prisma.salesDeal.delete({ where: { id } });

// ---- imports ---------------------------------------------------------------

/** Keeps one pending upload: older ones that were never applied are dropped (they hold contacts). */
export async function saveImport(fileName: string, data: SalesData, by: string): Promise<string> {
  const [, created] = await prisma.$transaction([
    prisma.salesImport.deleteMany({ where: { appliedAt: null } }),
    prisma.salesImport.create({ data: { fileName, data: json(data), createdBy: by } }),
  ]);
  return created.id;
}

export async function getImport(id: string) {
  const r = await prisma.salesImport.findUnique({ where: { id } });
  return r && { ...r, data: r.data as unknown as SalesData };
}

export const lastApplied = () => prisma.salesImport.findFirst({ where: { appliedAt: { not: null } }, orderBy: { appliedAt: "desc" } });

/**
 * Replaces every deal (and its history) with the import's rows, in one
 * transaction. The stored upload keeps only its counts afterwards.
 */
export async function applyImport(importId: string, rows: DealRow[], by: string) {
  await prisma.$transaction(async (tx) => {
    await tx.salesDeal.deleteMany({});
    const created = await tx.salesDeal.createManyAndReturn({
      data: rows.map((r) => ({ ...r, details: json(r.details), links: json(r.links), createdBy: by, updatedBy: by })),
      select: { id: true, statusId: true },
    });
    await tx.salesEvent.createMany({ data: created.map((d) => ({ dealId: d.id, kind: "imported", toStatus: d.statusId, by })) });
    await tx.salesImport.update({ where: { id: importId }, data: { appliedAt: new Date(), appliedBy: by, dealCount: rows.length, data: json({ applied: true }) } });
  }, { timeout: 60_000 });
}
