// lib/sales/store.ts — sales deals in the dashboard database (Prisma). The rules
// live in lib/sales/deals.ts; this file only reads and writes, and writes every
// change to sales_events in the same transaction.
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { EMPTY_GLOBAL, GLOBAL_KEYS, changedFields, completeness, fillTier, nextPeak, stageRank, toDeal, type DealRow, type GlobalPart, type StoredDeal } from "./deals";
import type { SalesData } from "./parse";
import { PAGE_SIZE, summaryFromGroups, type ListQuery } from "./list";
import { weeklyRows } from "./charts";

export type SalesDealView = ReturnType<typeof toDeal> & { archived: boolean };

const json = (v: unknown) => v as Prisma.InputJsonValue;

// ---- the list: one page of rows, cards counted in the database ---------------

const ORDER: Record<ListQuery["sort"], Prisma.SalesDealOrderByWithRelationInput[]> = {
  org: [{ org: "asc" }, { id: "asc" }],
  recent: [{ updatedAt: "desc" }, { id: "asc" }],
  complete: [{ fillTier: "desc" }, { completeness: "desc" }, { org: "asc" }, { id: "asc" }],
  incomplete: [{ fillTier: "asc" }, { completeness: "asc" }, { org: "asc" }, { id: "asc" }],
};

const TEXT_SEARCH = ["org", "segment", "picName"] as const;
const CONTACT_SEARCH = ["contactName", "contactEmail"] as const;

/** Contacts are searched only for editors: a viewer could otherwise probe who a deal's contact is. */
function listWhere(q: ListQuery, withContacts: boolean): Prisma.SalesDealWhereInput {
  const fields = withContacts ? [...TEXT_SEARCH, ...CONTACT_SEARCH] : TEXT_SEARCH;
  return {
    pipeline: q.pipeline,
    ...(q.archived ? {} : { archivedAt: null }),
    ...(q.status ? { statusId: q.status } : {}),
    ...(q.q ? { OR: fields.map((f) => ({ [f]: { contains: q.q, mode: "insensitive" as const } })) } : {}),
  };
}

export async function searchDeals(q: ListQuery, withContacts: boolean): Promise<{ deals: SalesDealView[]; total: number }> {
  const where = listWhere(q, withContacts);
  const [rows, total] = await Promise.all([
    prisma.salesDeal.findMany({
      where,
      orderBy: ORDER[q.sort],
      skip: (q.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.salesDeal.count({ where }),
  ]);
  return { deals: rows.map((r) => ({ ...toDeal(r as StoredDeal), archived: !!r.archivedAt })), total };
}

/** The cards and counts of one pipeline (not archived), plus deals per pipeline for the tabs. */
export async function pipelineStats(pipeline: string) {
  const live = { pipeline, archivedAt: null };
  const [byStatus, bySegment, byPic, money, perPipeline, leadsOn] = await Promise.all([
    prisma.salesDeal.groupBy({ by: ["statusId"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["segment"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["picName"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["statusId", "grantCurrency"], where: { ...live, grantAmount: { not: null } }, _sum: { grantAmount: true } }),
    prisma.salesDeal.groupBy({ by: ["pipeline"], where: { archivedAt: null }, _count: { _all: true } }),
    // "Leads on" lives in details (JSON), which groupBy cannot reach.
    prisma.$queryRaw<{ label: string; status_id: string; n: number }[]>`
      SELECT coalesce(details->>'leadsOn', '') AS label, status_id, count(*)::int AS n
      FROM sales_deals WHERE pipeline = ${pipeline} AND archived_at IS NULL GROUP BY 1, 2`,
  ]);
  const counted = <T,>(rows: T[], label: (r: T) => string, n: (r: T) => number) =>
    rows.map((r) => ({ label: label(r), count: n(r) }))
      .sort((a, b) => Number(!a.label) - Number(!b.label) || b.count - a.count || a.label.localeCompare(b.label));
  return {
    summary: summaryFromGroups(
      byStatus.map((g) => ({ statusId: g.statusId, n: g._count._all })),
      money.map((g) => ({ statusId: g.statusId, currency: g.grantCurrency, sum: g._sum.grantAmount ?? 0 })),
    ),
    segments: counted(bySegment, (g) => g.segment, (g) => g._count._all),
    pics: counted(byPic, (g) => g.picName, (g) => g._count._all),
    weeks: weeklyRows(leadsOn.map((g) => ({ label: g.label, statusId: g.status_id, n: g.n }))),
    perPipeline: Object.fromEntries(perPipeline.map((g) => [g.pipeline, g._count._all])) as Record<string, number>,
  };
}

/** Segments and PICs already in use, offered while typing in the form. */
export async function suggestionValues() {
  const [segments, pics] = await Promise.all([
    prisma.salesDeal.groupBy({ by: ["segment"], orderBy: { segment: "asc" } }),
    prisma.salesDeal.groupBy({ by: ["picName"], orderBy: { picName: "asc" } }),
  ]);
  return { segments: segments.map((g) => g.segment).filter(Boolean), pics: pics.map((g) => g.picName).filter(Boolean) };
}

export async function getDeal(id: string) {
  const r = await prisma.salesDeal.findUnique({ where: { id }, include: { events: { orderBy: { at: "desc" }, take: 50 } } });
  return r && { deal: { ...toDeal(r as StoredDeal), archived: !!r.archivedAt }, row: r, events: r.events };
}

export const countDeals = () => prisma.salesDeal.count();

type FormDeal = Omit<DealRow, "picEmail" | "sourceRow">;

const withoutGlobal = (r: DealRow) => { const c = { ...r }; delete c.global; return c; };

/** The Global part as stored: one column per field (lib/sales/deals.ts GlobalPart). */
const globalOf = (r: Partial<GlobalPart>): GlobalPart =>
  Object.fromEntries(GLOBAL_KEYS.map((k) => [k, r[k] ?? EMPTY_GLOBAL[k]])) as GlobalPart;

export async function createDeal(input: FormDeal, by: string): Promise<string> {
  const { global, ...d } = input;
  const deal = await prisma.salesDeal.create({
    data: { ...d, ...globalOf(global ?? {}), peakRank: stageRank(d.statusId), completeness: completeness(d), fillTier: fillTier(d),
      details: json(d.details), links: json(d.links), createdBy: by, updatedBy: by,
      events: { create: { kind: "created", toStatus: d.statusId, by } } },
  });
  return deal.id;
}

export type UpdateResult = "ok" | "conflict" | "missing" | "unchanged";

/**
 * Saves an edit made on a page loaded at `version` (the deal's updatedAt then).
 * "conflict" when someone saved the deal in between: nothing is overwritten.
 */
export async function updateDeal(id: string, input: FormDeal, version: string, by: string): Promise<UpdateResult> {
  const { global, ...d } = input;
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    if (before.updatedAt.toISOString() !== version) return "conflict";
    const prev = { ...before, global: globalOf(before) } as unknown as DealRow;
    const fields = changedFields(prev, { ...prev, ...d, global: globalOf(global ?? {}) });
    if (fields.length === 0) return "unchanged";
    const picEmail = d.picName === before.picName ? before.picEmail : "";
    await tx.salesDeal.update({ where: { id }, data: { ...d, ...globalOf(global ?? {}), picEmail, peakRank: nextPeak(before.peakRank, d.statusId),
      completeness: completeness(d), fillTier: fillTier(d), details: json(d.details), links: json(d.links), updatedBy: by } });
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
    await tx.salesDeal.update({ where: { id }, data: { statusId, peakRank: nextPeak(before.peakRank, statusId), updatedBy: by } });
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
      // planImport rows carry no Global part; the Global import (applyGlobalImport) fills it.
      data: rows.map((r) => ({ ...withoutGlobal(r), peakRank: stageRank(r.statusId), completeness: completeness(r), fillTier: fillTier(r), details: json(r.details), links: json(r.links), createdBy: by, updatedBy: by })),
      select: { id: true, statusId: true },
    });
    await tx.salesEvent.createMany({ data: created.map((d) => ({ dealId: d.id, kind: "imported", toStatus: d.statusId, by })) });
    await tx.salesImport.update({ where: { id: importId }, data: { appliedAt: new Date(), appliedBy: by, dealCount: rows.length, data: json({ applied: true }) } });
  }, { timeout: 60_000 });
}
