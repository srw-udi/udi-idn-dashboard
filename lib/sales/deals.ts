// lib/sales/deals.ts — sales deals as the dashboard database keeps them. Pure.
//
//   Statuses: one standard list for every pipeline (the sheet had a different
//             one per tab). An import maps each old status to one of these.
//   Import:   the parsed workbook (lib/sales/parse.ts) → rows to insert.
//   Form:     what an editor types → a row, or the fields to fix.
import { PIPELINES, parseMoney, type Deal, type Link, type Money, type Outcome, type PipelineKind, type SalesData, type Status, type TextField } from "./parse";
import { summarize } from "./summary";

/** The largest .xlsx an admin can upload (Server Actions body limit in next.config.ts). */
export const MAX_UPLOAD_MB = 10;

export const STATUSES = [
  { id: "prospect", label: "Prospect", outcome: "open" },
  { id: "contacted", label: "Contacted (MQL)", outcome: "open" },
  { id: "meeting", label: "Meeting (SQL)", outcome: "open" },
  { id: "proposal", label: "Proposal", outcome: "open" },
  { id: "won", label: "Won", outcome: "won" },
  { id: "drop", label: "Drop", outcome: "dropped" },
] as const satisfies readonly { id: string; label: string; outcome: Outcome }[];
export type StatusId = (typeof STATUSES)[number]["id"];

export const isStatusId = (v: string): v is StatusId => STATUSES.some((s) => s.id === v);

/** The standard status an old one most likely means; null when it cannot tell. */
export function suggestStatus(s: Status): StatusId | null {
  if (s.outcome === "none") return "prospect";
  if (s.outcome === "dropped") return "drop";
  if (s.outcome === "won") return "won";
  const k = s.key;
  if (/propos|opportunit/.test(k)) return "proposal";
  if (/meeting|\bsql\b|_sql/.test(k)) return "meeting";
  if (/mql|contact/.test(k)) return "contacted";
  if (/prospect/.test(k)) return "prospect";
  return null;
}

export type StatusMapping = { key: string; label: string; count: number; suggested: StatusId | null };

/** Every old status in the workbook, once, in sheet order. */
export function statusMappings(data: SalesData): StatusMapping[] {
  const all = data.pipelines.flatMap((p) => p.deals);
  return summarize(all).statuses.map((s) => ({
    key: s.key, label: s.label, count: s.count,
    suggested: suggestStatus(all.find((d) => d.status.key === s.key)!.status),
  }));
}

/** One stored deal (table sales_deals), as written and read. */
export type DealRow = {
  pipeline: PipelineKind;
  org: string;
  segment: string;
  statusId: StatusId;
  picName: string;
  picEmail: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactWa: string;
  details: Partial<Record<TextField, string>>;
  links: Link[];
  grantAmount: number | null;
  grantCurrency: string;
  sourceRow: number | null;
};

export type ImportPlan = { rows: DealRow[]; missing: string[] };

/** The workbook as rows to insert; missing = old statuses without a (valid) mapping. */
export function planImport(data: SalesData, mapping: Record<string, string>): ImportPlan {
  const missing = new Set<string>();
  const rows: DealRow[] = [];
  for (const p of data.pipelines) {
    for (const d of p.deals) {
      const to = mapping[d.status.key];
      if (!to || !isStatusId(to)) { missing.add(d.status.label); continue; }
      rows.push({
        pipeline: p.kind,
        org: d.org,
        segment: d.segment,
        statusId: to,
        picName: d.pic?.name ?? "",
        picEmail: d.pic?.email ?? "",
        contactName: d.contact.name,
        contactRole: d.contact.role,
        contactEmail: d.contact.email,
        contactWa: d.contact.wa,
        details: d.fields,
        links: d.links,
        grantAmount: d.money?.amount ?? null,
        grantCurrency: d.money?.currency ?? "",
        sourceRow: d.row,
      });
    }
  }
  return { rows, missing: [...missing] };
}

// ---- links -----------------------------------------------------------------

const URL_ONLY = /^https?:\/\/\S+$/i;

/** One link per line: "Text | https://…" or a bare URL. */
export function parseLinks(text: string): { links: Link[]; bad: string[] } {
  const links: Link[] = [];
  const bad: string[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const bar = line.lastIndexOf("|");
    const url = (bar >= 0 ? line.slice(bar + 1) : line).trim();
    const label = bar >= 0 ? line.slice(0, bar).trim() : "";
    if (URL_ONLY.test(url)) links.push({ text: label || url, url });
    else bad.push(line);
  }
  return { links, bad };
}

export const formatLinks = (links: Link[]) => links.map((l) => (l.text === l.url ? l.url : `${l.text} | ${l.url}`)).join("\n");

// ---- the form --------------------------------------------------------------

/** Text fields each pipeline's form shows (the columns its sheet tab had). */
export const FORM_FIELDS: Record<PipelineKind, TextField[]> = {
  clients: ["product", "description", "leadsOn", "potential", "participants", "outcomes", "nextSteps"],
  partners: ["description", "potential", "mou", "nextSteps"],
  rfps: ["description", "potential", "grant", "outcomes", "nextSteps", "timeline"],
};
/** The fields every pipeline counts for completeness; one way to reach the contact (e-mail or WhatsApp) is one field. */
const COMMON = ["segment", "picName", "contactName", "contactRole", "reach", "links"] as const;

export const completenessTotal = (p: PipelineKind) => COMMON.length + FORM_FIELDS[p].length;

type ForCompleteness = Pick<DealRow, "pipeline" | "segment" | "picName" | "contactName" | "contactRole" | "contactEmail" | "contactWa" | "details" | "links">;

/** How many of its pipeline's fields a deal has filled in (status is required, so not counted). Stored on the row for sorting. */
export function completeness(d: ForCompleteness): number {
  const common = [d.segment, d.picName, d.contactName, d.contactRole, d.contactEmail || d.contactWa, d.links.length ? "x" : ""];
  return common.filter((v) => v.trim()).length + FORM_FIELDS[d.pipeline].filter((f) => (d.details[f] ?? "").trim()).length;
}

/** 2 = every field filled in, 1 = has a proposal link, 0 = the rest. Stored for the default order. */
export const fillTier = (d: ForCompleteness): 0 | 1 | 2 =>
  completeness(d) >= completenessTotal(d.pipeline) ? 2 : d.links.length > 0 ? 1 : 0;

const ALL_TEXT: TextField[] = ["product", "description", "leadsOn", "potential", "participants", "outcomes", "nextSteps", "mou", "grant", "timeline"];

export type FormField = "pipeline" | "org" | "statusId" | "contactEmail" | "links";
export type FormResult = { ok: true; deal: Omit<DealRow, "picEmail" | "sourceRow"> } | { ok: false; errors: FormField[] };

const clean = (s: string | undefined) => (s ?? "").replace(/\r\n/g, "\n").trim();
const one = (s: string | undefined) => clean(s).replace(/\s+/g, " ");

export function parseDealForm(f: Record<string, string | undefined>, statusIds: readonly string[]): FormResult {
  const errors: FormField[] = [];
  const pipeline = clean(f.pipeline);
  const org = one(f.org);
  const statusId = clean(f.statusId);
  const contactEmail = one(f.contactEmail);
  const { links, bad } = parseLinks(clean(f.links));
  if (!(PIPELINES as readonly string[]).includes(pipeline)) errors.push("pipeline");
  if (!org) errors.push("org");
  if (!statusIds.includes(statusId) || !isStatusId(statusId)) errors.push("statusId");
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) errors.push("contactEmail");
  if (bad.length) errors.push("links");
  if (errors.length) return { ok: false, errors };

  const details: DealRow["details"] = {};
  for (const k of ALL_TEXT) {
    const v = clean(f[k]);
    if (v) details[k] = v;
  }
  const money: Money | null = details.grant ? parseMoney(details.grant) : null;
  return {
    ok: true,
    deal: {
      pipeline: pipeline as PipelineKind, org, statusId: statusId as StatusId,
      segment: one(f.segment), picName: one(f.picName),
      contactName: one(f.contactName), contactRole: one(f.contactRole), contactEmail, contactWa: one(f.contactWa),
      details, links, grantAmount: money?.amount ?? null, grantCurrency: money?.currency ?? "",
    },
  };
}

type Comparable = Omit<DealRow, "sourceRow" | "picEmail"> & Partial<Pick<DealRow, "sourceRow" | "picEmail">>;
const SCALARS = ["pipeline", "org", "segment", "statusId", "picName", "contactName", "contactRole", "contactEmail", "contactWa"] as const;

/** The fields an edit changed (scalars by name, details by their key, "links"). */
export function changedFields(before: Comparable, after: Comparable): string[] {
  const out: string[] = SCALARS.filter((k) => (before[k] ?? "") !== (after[k] ?? ""));
  for (const k of ALL_TEXT) if ((before.details[k] ?? "") !== (after.details[k] ?? "")) out.push(k);
  if (JSON.stringify(before.links) !== JSON.stringify(after.links)) out.push("links");
  return out;
}

// ---- reading back ----------------------------------------------------------

export type StoredDeal = Omit<DealRow, "statusId" | "pipeline" | "details" | "links"> & {
  id: string; pipeline: string; statusId: string; details: unknown; links: unknown; updatedAt: Date; completeness?: number;
};

/** A stored deal in the parsed shape, so lib/sales/summary.ts and the page work on both. */
export function toDeal(r: StoredDeal): Deal & { id: string; pipeline: PipelineKind; statusId: StatusId; updatedAt: Date; completeness: number } {
  const i = STATUSES.findIndex((s) => s.id === r.statusId);
  const st = STATUSES[i] ?? STATUSES[0];
  return {
    id: r.id,
    pipeline: ((PIPELINES as readonly string[]).includes(r.pipeline) ? r.pipeline : "clients") as PipelineKind,
    statusId: st.id,
    updatedAt: r.updatedAt,
    completeness: r.completeness ?? 0,
    row: r.sourceRow ?? 0,
    org: r.org,
    segment: r.segment,
    pic: r.picName ? { name: r.picName, email: r.picEmail } : null,
    status: { label: st.label, key: st.id, order: i < 0 ? 0 : i, outcome: st.outcome },
    contact: { name: r.contactName, role: r.contactRole, email: r.contactEmail, wa: r.contactWa },
    fields: (r.details ?? {}) as Deal["fields"],
    links: Array.isArray(r.links) ? (r.links as Link[]) : [],
    money: r.grantAmount === null ? null : { amount: r.grantAmount, currency: r.grantCurrency as Money["currency"] },
  };
}
