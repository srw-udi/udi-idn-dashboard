// lib/sales/store.ts — sales deals in the dashboard database (Prisma). The rules
// live in lib/sales/deals.ts; this file only reads and writes, and writes every
// change to sales_events in the same transaction.
import { countSigned } from "./partners";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { EMPTY_GLOBAL, GLOBAL_KEYS, changedFields, completeness, fillTier, nextPeak, planPoolUpdate, stageRank, toDeal, type DealRow, type GlobalPart, type PoolRow, type StoredDeal } from "./deals";
import type { SalesData } from "./parse";
import { summaryFromGroups, type ListQuery } from "./list";
import { byDeadline, deadlineCounts, inDeadline, type Deadline } from "./deadline";
import { weeklyRows } from "./charts";
import { ACTIVE, todayJakarta } from "./week";
import { ACTIVE_STAGES, closing, type Pillar } from "./lead";
import type { BoardLead, UpdateInput } from "./board";
import { companyKey, tracksOf, type Track, type TrackLead } from "./track";
import { globalMetrics, globalRow, krwOf, type GlobalRow, type planGlobalImport } from "./global";

export type SalesDealView = ReturnType<typeof toDeal> & { archived: boolean; krwRate?: number | null };

const jakartaDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
const json = (v: unknown) => v as Prisma.InputJsonValue;

// ---- Sales or Non-Sales (lib/sales/track.ts) ---------------------------------

/** One menu's leads: every list and count of that menu is limited to these ids. */
export type OnTrack = { track: Track; ids: string[] };

/** What the rule needs to know of every lead, archived ones included. In HQ's sheet = a Global import touched it. */
export async function trackLeads(db: Pick<typeof prisma, "$queryRaw"> = prisma): Promise<TrackLead[]> {
  return db.$queryRaw<TrackLead[]>`
    SELECT d.id, d.org, d.track, d.lead_type AS "leadType",
      (d.budget_krw IS NOT NULL OR d.budget_local IS NOT NULL) AND d.win_rate IS NOT NULL AS potential,
      coalesce(jsonb_typeof(d.hq_base), 'null') <> 'null' OR EXISTS (SELECT 1 FROM sales_events e WHERE e.deal_id = d.id AND e.kind = 'global') AS global
    FROM sales_deals d`;
}

export async function onTrack(track: Track): Promise<OnTrack & { any: boolean }> {
  const all = tracksOf(await trackLeads());
  return { track, ids: [...all].flatMap(([id, t]) => (t === track ? [id] : [])), any: all.size > 0 };
}

/**
 * Moves a company to the other menu: writes the choice on each of its leads
 * and a line in their history, and nothing else. Returns the leads moved.
 */
export async function setTrack(id: string, track: Track, by: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const all = await trackLeads(tx);
    const org = all.find((l) => l.id === id)?.org;
    if (org === undefined) return 0;
    const from = tracksOf(all).get(id)!;
    const ids = all.filter((l) => companyKey(l.org) === companyKey(org) && (from !== track || l.track !== track)).map((l) => l.id);
    await tx.salesDeal.updateMany({ where: { id: { in: ids } }, data: { track, updatedBy: by } });
    if (from === track) return 0;   // already there: the choice is kept, nothing moved
    await tx.salesEvent.createMany({ data: ids.map((dealId) => ({ dealId, by, kind: "track", fromStatus: from, toStatus: track })) });
    return ids.length;
  });
}

// ---- the list: one page of rows, cards counted in the database ---------------

const ORDER: Record<Exclude<ListQuery["sort"], "deadline">, Prisma.SalesDealOrderByWithRelationInput[]> = {
  org: [{ org: "asc" }, { id: "asc" }],
  recent: [{ updatedAt: "desc" }, { id: "asc" }],
  complete: [{ fillTier: "desc" }, { completeness: "desc" }, { org: "asc" }, { id: "asc" }],
  incomplete: [{ fillTier: "asc" }, { completeness: "asc" }, { org: "asc" }, { id: "asc" }],
};

const TEXT_SEARCH = ["org", "segment", "picName"] as const;
const CONTACT_SEARCH = ["contactName", "contactEmail"] as const;

/** Active leads that still need a budget or a win rate. */
const MISSING = { statusId: { in: [...ACTIVE_STAGES] }, AND: [{ OR: [{ winRate: null }, { budgetLocal: null, budgetKrw: null }] }] } satisfies Prisma.SalesDealWhereInput;
/** On Non-Sales: active leads nobody is named for, or without a follow-up date. */
const UNPLANNED = { statusId: { in: [...ACTIVE_STAGES] }, AND: [{ OR: [{ picName: "" }, { followUpOn: null }] }] } satisfies Prisma.SalesDealWhereInput;
const missingOn = (on: OnTrack) => (on.track === "sales" ? MISSING : UNPLANNED);
export const countMissing = (on: OnTrack) => prisma.salesDeal.count({ where: { ...missingOn(on), archivedAt: null, id: { in: on.ids } } });

/** Contacts are searched only for editors: a viewer could otherwise probe who a deal's contact is. */
function listWhere(q: ListQuery, withContacts: boolean, on: OnTrack): Prisma.SalesDealWhereInput {
  const fields = withContacts ? [...TEXT_SEARCH, ...CONTACT_SEARCH] : TEXT_SEARCH;
  return {
    id: { in: on.ids },
    ...(q.miss ? missingOn(on) : q.pipeline === "all" ? {} : { pipeline: q.pipeline }),
    ...(q.archived ? {} : { archivedAt: null }),
    ...(q.status ? { statusId: q.status } : {}),
    ...(q.q ? { OR: fields.map((f) => ({ [f]: { contains: q.q, mode: "insensitive" as const } })) } : {}),
  };
}

/**
 * One page of the list, and how many leads each deadline filter has within the
 * same search. The ids come first, already in order: "longest overdue, closed
 * leads after the open ones, no deadline last" is a rule (lib/sales/deadline.ts),
 * not a column to sort by.
 */
export async function searchDeals(q: ListQuery, withContacts: boolean, on: OnTrack, today: string): Promise<{ deals: SalesDealView[]; total: number; due: Record<Deadline, number> }> {
  const found = await prisma.salesDeal.findMany({
    where: listWhere(q, withContacts, on),
    select: { id: true, org: true, statusId: true, followUpOn: true },
    orderBy: q.sort === "deadline" ? undefined : ORDER[q.sort],
  });
  const kept = found.filter((l) => inDeadline(l, q.deadline, today));
  const ids = (q.sort === "deadline" ? byDeadline(kept) : kept).slice((q.page - 1) * q.per, q.page * q.per).map((l) => l.id);
  const rows = await prisma.salesDeal.findMany({ where: { id: { in: ids } } });
  rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { deals: rows.map((r) => ({ ...toDeal(r as StoredDeal), krwRate: r.krwRate, archived: !!r.archivedAt })), total: kept.length, due: deadlineCounts(found, today) };
}

/**
 * The cards and counts of one pipeline (not archived), plus deals per pipeline
 * for the tabs. Partners at 05_Drop are not counted anywhere (members asked),
 * and partners count signed MoUs (lib/sales/partners.ts). "all" is every lead,
 * whatever its status, dropped partners included.
 */
export async function pipelineStats(pipeline: string, { ids }: OnTrack) {
  const live = { id: { in: ids }, ...(pipeline === "all" ? {} : { pipeline }), archivedAt: null, ...(pipeline === "partners" ? { statusId: { not: "drop" } } : {}) };
  const listSql = pipeline === "all" ? Prisma.empty : pipeline === "partners" ? Prisma.sql`AND pipeline = 'partners' AND status_id <> 'drop'` : Prisma.sql`AND pipeline = ${pipeline}`;
  const [byStatus, bySegment, byPic, money, perPipeline, all, leadsOn, mou] = await Promise.all([
    prisma.salesDeal.groupBy({ by: ["statusId"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["segment"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["picName"], where: live, _count: { _all: true } }),
    prisma.salesDeal.groupBy({ by: ["statusId", "grantCurrency"], where: { ...live, grantAmount: { not: null } }, _sum: { grantAmount: true } }),
    prisma.salesDeal.groupBy({ by: ["pipeline"], where: { id: { in: ids }, archivedAt: null, NOT: { pipeline: "partners", statusId: "drop" } }, _count: { _all: true } }),
    prisma.salesDeal.count({ where: { id: { in: ids }, archivedAt: null } }),
    // "Leads on" lives in details (JSON), which groupBy cannot reach.
    prisma.$queryRaw<{ label: string; status_id: string; n: number }[]>`
      SELECT coalesce(details->>'leadsOn', '') AS label, status_id, count(*)::int AS n
      FROM sales_deals WHERE id = ANY(${ids}::text[]) AND archived_at IS NULL ${listSql} GROUP BY 1, 2`,
    pipeline === "partners"
      ? prisma.$queryRaw<{ mou: string; n: number }[]>`
          SELECT coalesce(details->>'mou', '') AS mou, count(*)::int AS n
          FROM sales_deals WHERE pipeline = 'partners' AND id = ANY(${ids}::text[]) AND archived_at IS NULL AND status_id <> 'drop' GROUP BY 1`
      : Promise.resolve([]),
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
    perPipeline: { all, ...Object.fromEntries(perPipeline.map((g) => [g.pipeline, g._count._all])) } as Record<string, number>,
    mouSigned: pipeline === "partners" ? countSigned(mou) : null,
  };
}

// ---- the Global report: deals that reached 00_MQL ----------------------------

const GLOBAL_WHERE = { peakRank: { gte: 1 }, archivedAt: null } satisfies Prisma.SalesDealWhereInput;

/** HQ metrics and counts per status over every deal in the report (a few columns each), plus one page of rows. */
export async function globalReport(q: ListQuery, withContacts: boolean, rate: number | null, today: string) {
  const fields = withContacts ? [...GLOBAL_SEARCH, ...CONTACT_SEARCH] : GLOBAL_SEARCH;
  const where: Prisma.SalesDealWhereInput = {
    ...GLOBAL_WHERE,
    ...(q.status ? { statusId: q.status } : {}),
    ...(q.q ? { OR: fields.map((f) => ({ [f]: { contains: q.q, mode: "insensitive" as const } })) } : {}),
  };
  const [all, rows, total] = await Promise.all([
    prisma.salesDeal.findMany({ where: GLOBAL_WHERE, select: { statusId: true, peakRank: true, budgetLocal: true, budgetKrw: true, krwRate: true, winRate: true, followUpOn: true } }),
    prisma.salesDeal.findMany({
      where,
      orderBy: q.gsort === "followup"
        // soonest follow-up first (overdue on top), then by name
        ? [{ followUpOn: { sort: "asc", nulls: "last" } }, { org: "asc" }, { id: "asc" }]
        // leads with an amount first: rupiah amounts largest first, then KRW typed by hand (HQ's sheet), then none
        : [{ budgetLocal: { sort: "desc", nulls: "last" } }, { budgetKrw: { sort: "desc", nulls: "last" } }, { followUpOn: { sort: "asc", nulls: "last" } }, { org: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.per, take: q.per,
    }),
    prisma.salesDeal.count({ where }),
  ]);
  const byStatus = new Map<string, number>();
  for (const d of all) byStatus.set(d.statusId, (byStatus.get(d.statusId) ?? 0) + 1);
  return {
    metrics: globalMetrics(all, rate, today),
    byStatus: [...byStatus].map(([statusId, n]) => ({ statusId, n })),
    deals: rows.map((r) => ({ ...toDeal(r as StoredDeal), krwRate: r.krwRate, archived: false })),
    total,
  };
}

/** Every deal in the report, in HQ's columns (the .xlsx for the Global Sales Dashboard). */
export async function globalExportRows(rate: number | null) {
  const rows = await prisma.salesDeal.findMany({ where: GLOBAL_WHERE, orderBy: [{ leadCreatedOn: { sort: "asc", nulls: "last" } }, { org: "asc" }] });
  return rows.map((r) => globalRow({ ...r, followUpOn: r.followUpOn, endOn: r.endOn, leadCreatedOn: r.leadCreatedOn }, rate));
}

const GLOBAL_SEARCH = ["org", "projectName", "picName", "creatorName", "segment"] as const;

/** Segments and PICs already in use, offered while typing in the form. */
export async function suggestionValues() {
  const [segments, pics] = await Promise.all([
    prisma.salesDeal.groupBy({ by: ["segment"], orderBy: { segment: "asc" } }),
    prisma.salesDeal.groupBy({ by: ["picName"], orderBy: { picName: "asc" } }),
  ]);
  return { segments: segments.map((g) => g.segment).filter(Boolean), pics: pics.map((g) => g.picName).filter(Boolean) };
}

export async function getDeal(id: string) {
  const r = await prisma.salesDeal.findUnique({ where: { id }, include: { events: { orderBy: { at: "desc" }, take: 50 }, updates: { orderBy: { at: "desc" } } } });
  return r && { deal: { ...toDeal(r as StoredDeal), archived: !!r.archivedAt }, row: r, events: r.events, updates: r.updates };
}

export const countDeals = () => prisma.salesDeal.count();

type FormDeal = Omit<DealRow, "sourceRow">;

const withoutGlobal = (r: DealRow) => { const c = { ...r }; delete c.global; return c; };

/** The Global part as stored: one column per field (lib/sales/deals.ts GlobalPart). */
const globalOf = (r: Partial<GlobalPart>): GlobalPart =>
  Object.fromEntries(GLOBAL_KEYS.map((k) => [k, r[k] ?? EMPTY_GLOBAL[k]])) as GlobalPart;

/** rate = KRW per rupiah today: kept with the budget typed today, so a later rate does not change it. */
export async function createDeal(input: FormDeal, by: string, rate: number | null = null): Promise<string> {
  const { global, ...d } = input;
  const g = globalOf(global ?? {});
  const deal = await prisma.salesDeal.create({
    data: { ...d, ...g, ...closing(d.statusId, g, todayJakarta()), leadCreatedOn: g.leadCreatedOn ?? todayJakarta(), krwRate: g.budgetLocal !== null ? rate : null, peakRank: stageRank(d.statusId), completeness: completeness(d), fillTier: fillTier(d),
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
export async function updateDeal(id: string, input: FormDeal, version: string, by: string, rate: number | null = null): Promise<UpdateResult> {
  const { global, ...d } = input;
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    if (before.updatedAt.toISOString() !== version) return "conflict";
    const prev = { ...before, global: globalOf(before) } as unknown as DealRow;
    const typed = globalOf(global ?? {});
    const g = d.statusId === before.statusId ? typed : { ...typed, ...closing(d.statusId, typed, todayJakarta(), before.statusId) };
    const fields = changedFields(prev, { ...prev, ...d, global: g });
    if (fields.length === 0) return "unchanged";
    await tx.salesDeal.update({ where: { id }, data: { ...d, ...g, krwRate: g.budgetLocal === null ? null : g.budgetLocal !== before.budgetLocal ? rate : before.krwRate, peakRank: nextPeak(before.peakRank, d.statusId),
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

/** A stage change; a drop carries its reason (lib/sales/lead.ts closing). */
export async function setStatus(id: string, statusId: string, by: string, dropReason = ""): Promise<UpdateResult> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    if (before.statusId === statusId) return "unchanged";
    await tx.salesDeal.update({ where: { id }, data: { statusId, ...closing(statusId, { winRate: before.winRate, endOn: before.endOn, dropReason: dropReason || before.dropReason }, todayJakarta(), before.statusId),
      peakRank: nextPeak(before.peakRank, statusId), updatedBy: by } });
    await tx.salesEvent.create({ data: { dealId: id, by, kind: "status", fromStatus: before.statusId, toStatus: statusId } });
    return "ok";
  });
}

/** One press on the Sales home page: the pillar of one lead. */
export async function setPillar(id: string, pillar: Pillar, by: string) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.salesDeal.updateMany({ where: { id, NOT: { pillar } }, data: { pillar, updatedBy: by } });
    if (count) await tx.salesEvent.create({ data: { dealId: id, by, kind: "edited", fields: ["pillar"] } });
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

const EDITS = ["edited", "status", "update"];
/** The fields someone changed here, from the history: they stay when a sheet is uploaded for the first time. */
const editedOf = (events: { kind: string; fields: string[] }[]) =>
  [...new Set(events.filter((e) => EDITS.includes(e.kind)).flatMap((e) => [...e.fields, ...(e.kind === "status" ? ["statusId"] : [])]))];
const withEdits = { events: { where: { kind: { in: EDITS } }, select: { kind: true, fields: true } } } as const;

/** What the upload would do to the leads here (the preview in /admin/sales, and the apply below). */
export async function poolUpdate(rows: DealRow[]) {
  const pool = await prisma.salesDeal.findMany({ include: withEdits, orderBy: [{ sourceRow: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }] });
  return planPoolUpdate(rows, pool.map((d): PoolRow => ({
    id: d.id, pipeline: d.pipeline as DealRow["pipeline"], org: d.org, segment: d.segment, statusId: d.statusId as DealRow["statusId"],
    picName: d.picName, picEmail: d.picEmail, contactName: d.contactName, contactRole: d.contactRole, contactEmail: d.contactEmail, contactWa: d.contactWa,
    details: d.details as DealRow["details"], links: d.links as DealRow["links"], grantAmount: d.grantAmount, grantCurrency: d.grantCurrency,
    base: d.poolBase as Record<string, unknown> | null, edited: editedOf(d.events),
  })));
}

/**
 * Applies an upload of the leads sheet in one transaction: leads already here are
 * updated (lib/sales/merge.ts), new ones added, none removed. The stored upload
 * keeps only its counts afterwards.
 */
export async function applyImport(importId: string, rows: DealRow[], by: string) {
  const plan = await poolUpdate(rows);
  const today = todayJakarta();
  await prisma.$transaction(async (tx) => {
    for (const u of plan.updates) {
      const before = await tx.salesDeal.findUniqueOrThrow({ where: { id: u.id } });
      const status = u.fields.includes("statusId");
      await tx.salesDeal.update({ where: { id: u.id }, data: u.fields.length === 0 ? { poolBase: json(u.base) } : {
        ...u.deal, ...(status ? closing(u.deal.statusId, before, today, u.from) : {}), peakRank: nextPeak(before.peakRank, u.deal.statusId),
        completeness: completeness(u.deal), fillTier: fillTier(u.deal), details: json(u.deal.details), links: json(u.deal.links), poolBase: json(u.base), updatedBy: by } });
      if (u.fields.length) await tx.salesEvent.create({ data: { dealId: u.id, by, kind: "imported", fromStatus: status ? u.from : null, toStatus: status ? u.deal.statusId : null, fields: u.fields.filter((f) => f !== "statusId") } });
    }
    // planImport rows carry no Global part; the Global import (applyGlobalImport) fills it.
    const created = await tx.salesDeal.createManyAndReturn({
      data: plan.added.map(({ row: r, base }) => ({ ...withoutGlobal(r), peakRank: stageRank(r.statusId), completeness: completeness(r), fillTier: fillTier(r), details: json(r.details), links: json(r.links), poolBase: json(base), createdBy: by, updatedBy: by })),
      select: { id: true, statusId: true },
    });
    await tx.salesEvent.createMany({ data: created.map((d) => ({ dealId: d.id, kind: "imported", toStatus: d.statusId, by })) });
    await tx.salesImport.update({ where: { id: importId }, data: { appliedAt: new Date(), appliedBy: by, dealCount: rows.length, data: json({ applied: true }) } });
  }, { timeout: 60_000 });
}

// ---- the Global Sales Dashboard import ---------------------------------------

export type GlobalImportData = { kind: "global"; rows: GlobalRow[] };
export const isGlobalImport = (d: unknown): d is GlobalImportData => !!d && typeof d === "object" && (d as { kind?: string }).kind === "global";

/** Pending like the pool import (one at a time, contacts dropped once applied). */
export async function saveGlobalImport(fileName: string, rows: GlobalRow[], by: string): Promise<string> {
  const [, created] = await prisma.$transaction([
    prisma.salesImport.deleteMany({ where: { appliedAt: null } }),
    prisma.salesImport.create({ data: { fileName, data: json({ kind: "global", rows }), createdBy: by } }),
  ]);
  return created.id;
}

/** The pool as the Global import matches it: every deal, archived included, oldest first. */
export async function poolForGlobal() {
  const rows = await prisma.salesDeal.findMany({ include: withEdits, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map((d) => ({
    id: d.id, org: d.org, statusId: d.statusId, peakRank: d.peakRank, contactName: d.contactName, contactRole: d.contactRole, contactEmail: d.contactEmail, contactWa: d.contactWa,
    current: globalOf(d) as Record<string, unknown>, base: d.hqBase as Record<string, unknown> | null, edited: editedOf(d.events),
  }));
}

/**
 * Applies a Global import in one transaction: matched deals take what
 * the sheet changed; second projects and companies missing from the pool
 * are added (clients). Every deal gets a "global" event.
 */
export async function applyGlobalImport(importId: string, plan: ReturnType<typeof planGlobalImport>, by: string) {
  await prisma.$transaction(async (tx) => {
    for (const u of plan.updates) {
      const before = await tx.salesDeal.findUniqueOrThrow({ where: { id: u.dealId } });
      const end = u.fromStatus !== u.toStatus ? closing(u.toStatus, { winRate: u.data.winRate ?? before.winRate, endOn: u.data.endOn ?? before.endOn, dropReason: before.dropReason }, todayJakarta(), u.fromStatus) : {};
      await tx.salesDeal.update({ where: { id: u.dealId }, data: { ...u.data, statusId: u.toStatus, ...end, peakRank: u.peakRank, hqBase: json(u.base), updatedBy: by } });
      if (u.fromStatus === u.toStatus && Object.keys(u.data).length === 0) continue;   // nothing changed: no line in the history
      await tx.salesEvent.create({ data: { dealId: u.dealId, by, kind: "global",
        fromStatus: u.fromStatus !== u.toStatus ? u.fromStatus : null, toStatus: u.fromStatus !== u.toStatus ? u.toStatus : null } });
    }
    for (const c of plan.creates) {
      const deal = await tx.salesDeal.create({ data: {
        pipeline: "clients", org: c.org, statusId: c.statusId, peakRank: c.peakRank, ...c.data, hqBase: json({ ...c.data, statusId: c.statusId }),
        createdBy: by, updatedBy: by,
      } });
      await tx.salesEvent.create({ data: { dealId: deal.id, by, kind: "global", toStatus: c.statusId } });
    }
    await tx.salesImport.update({ where: { id: importId }, data: { appliedAt: new Date(), appliedBy: by,
      dealCount: plan.updates.length + plan.creates.length, data: json({ kind: "global", applied: true }) } });
  }, { timeout: 60_000 });
}

// ---- who to contact this week (lib/sales/week.ts) -----------------------------

const ACTIVE_WHERE = { archivedAt: null, statusId: { in: [...ACTIVE] } } satisfies Prisma.SalesDealWhereInput;

/**
 * The leads behind Home, Follow-ups and Insights, with the latest update of each:
 * every active one, prospects and nurture leads once they have a follow-up date,
 * and won deals (for the time to close). No contact details.
 */
export async function boardLeads(rate: number | null, { ids }: OnTrack): Promise<BoardLead[]> {
  const rows = await prisma.salesDeal.findMany({
    where: { id: { in: ids }, archivedAt: null, OR: [{ statusId: { in: [...ACTIVE_STAGES, "won"] } }, { statusId: { in: [...ACTIVE] }, followUpOn: { not: null } }] },
    include: { updates: { orderBy: { at: "desc" }, take: 1 } },
    orderBy: [{ org: "asc" }, { id: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id, org: r.org, project: r.projectName, pipeline: r.pipeline, statusId: r.statusId, pillar: r.pillar, industry: r.industry, leadType: r.leadType,
    krw: krwOf(r, rate), local: r.budgetLocal, winRate: r.winRate, closeOn: r.closeOn, endOn: r.endOn,
    createdOn: r.leadCreatedOn ?? jakartaDay(r.createdAt), followUpOn: r.followUpOn,
    nextStep: ((r.details ?? {}) as Record<string, string>).nextSteps ?? "", picName: r.picName, picEmail: r.picEmail,
    last: r.updates[0] ? { onDay: r.updates[0].onDay, channel: r.updates[0].channel, text: r.updates[0].text } : null,
  }));
}

/** The weekly save before today, for "since last week" on Home. */
export const lastSnapshot = (today: string) => prisma.salesSnapshot.findFirst({ where: { day: { lt: today } }, orderBy: { day: "desc" } });

/** One update: a new line in the activity, the next step and date, and the win rate when given. A prospect is contacted now (00_MQL). */
export async function addUpdate(id: string, u: UpdateInput, by: string): Promise<"ok" | "missing"> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    const details = { ...((before.details ?? {}) as Record<string, string>) };
    const was = details.nextSteps ?? "";
    if (u.nextStep) details.nextSteps = u.nextStep; else delete details.nextSteps;
    const statusId = before.statusId === "prospect" ? "contacted" : before.statusId;
    const winRate = u.winRate ?? before.winRate;
    const fields = [...(was !== u.nextStep ? ["nextSteps"] : []), ...(before.followUpOn !== u.nextOn ? ["followUpOn"] : []), ...(before.winRate !== winRate ? ["winRate"] : [])];
    const full = { ...before, pipeline: before.pipeline as DealRow["pipeline"], details, links: before.links as DealRow["links"] };
    await tx.salesDeal.update({ where: { id }, data: { details, followUpOn: u.nextOn, winRate, statusId, peakRank: nextPeak(before.peakRank, statusId),
      completeness: completeness(full), fillTier: fillTier(full), updatedBy: by } });
    await tx.salesUpdate.create({ data: { dealId: id, onDay: todayJakarta(), channel: u.channel, text: u.text, nextStep: u.nextStep, nextOn: u.nextOn, winRate: u.winRate, by } });
    const moved = statusId !== before.statusId;
    if (moved || fields.length) await tx.salesEvent.create({ data: { dealId: id, by, kind: moved ? "status" : "update", fromStatus: moved ? before.statusId : null, toStatus: moved ? statusId : null, fields } });
    return "ok";
  });
}

/** The plan page: active leads, not scheduled first (new ones before the rest), then by date; one page. */
export async function planList(q: ListQuery, mine: string | null, withContacts: boolean, { ids }: OnTrack) {
  const fields = withContacts ? [...TEXT_SEARCH, ...CONTACT_SEARCH] : TEXT_SEARCH;
  const where: Prisma.SalesDealWhereInput = {
    ...ACTIVE_WHERE,
    id: { in: ids },
    ...(mine ? { picEmail: mine } : {}),
    ...(q.status ? { statusId: q.status } : {}),
    ...(q.q ? { OR: fields.map((f) => ({ [f]: { contains: q.q, mode: "insensitive" as const } })) } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.salesDeal.findMany({ where, orderBy: [{ followUpOn: { sort: "asc", nulls: "first" } }, { peakRank: "asc" }, { org: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.per, take: q.per }),
    prisma.salesDeal.count({ where }),
  ]);
  return { leads: rows.map((r) => ({ ...toDeal(r as StoredDeal), archived: false })), total };
}

/** Next contact date and PIC, set on the plan page. */
export async function setSchedule(id: string, followUpOn: string | null, pic: { email: string; name: string }, by: string): Promise<UpdateResult> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.salesDeal.findUnique({ where: { id } });
    if (!before) return "missing";
    const fields = [
      ...((before.followUpOn ?? null) !== followUpOn ? ["followUpOn"] : []),
      ...(before.picEmail !== pic.email || before.picName !== pic.name ? ["picName"] : []),
    ];
    if (!fields.length) return "unchanged";
    await tx.salesDeal.update({ where: { id }, data: { followUpOn, picEmail: pic.email, picName: pic.name, updatedBy: by } });
    await tx.salesEvent.create({ data: { dealId: id, by, kind: "edited", fields } });
    return "ok";
  });
}

// ---- Standard v0.4: the outreach list beside HQ's tab ----------------------------

/**
 * Contacted (Standard v0.4, Section 4) from the outreach list: every entry that
 * reached 00 at some point, and those whose first contact the dashboard recorded
 * inside the period (status changed away from prospect). Imported entries carry
 * no contact date, so the period count covers contacts logged here only.
 */
export async function outreachContacted(p: { from: string; to: string }) {
  const [total, inPeriod] = await Promise.all([
    prisma.salesDeal.count({ where: { peakRank: { gte: 1 } } }),
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(DISTINCT e.deal_id) AS n FROM sales_events e
      WHERE e.kind = 'status' AND e.from_status = 'prospect'
        AND (e.at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::date BETWEEN ${p.from}::date AND ${p.to}::date`,
  ]);
  return { total, inPeriod: Number(inPeriod[0]?.n ?? 0) };
}

/** Outreach entries that ever replied: compared with HQ's tab (missingFromHq). */
export async function repliedOutreach() {
  return prisma.salesDeal.findMany({
    where: { peakRank: { gte: 1 } },
    select: { id: true, org: true, pipeline: true, statusId: true, peakRank: true, picName: true },
    orderBy: [{ org: "asc" }],
  });
}
