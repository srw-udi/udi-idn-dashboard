// lib/ai/chat-context.ts — what the dashboard chat (members and guests) sends to the
// model: a clean conversation, the system prompt, and Sales deals without
// anyone's contact details (no contact name, role, e-mail, WhatsApp, links or
// PIC e-mail; no free-text description, which often names people).
//
// Pure: no Prisma, no fetch.
import { STATUSES } from "@/lib/sales/deals";
import type { Track } from "@/lib/sales/track";

export type ChatMsg = { role: "user" | "assistant"; content: string };
export const MAX_TURNS = 12;
const MAX_CHARS = 6000;

/** The client's history, or null when there is no question to answer. */
export function cleanHistory(raw: unknown): ChatMsg[] | null {
  if (!Array.isArray(raw)) return null;
  const msgs = raw
    .filter((m): m is ChatMsg => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_CHARS) }))
    .filter((m) => m.content)
    .slice(-MAX_TURNS);
  return msgs.length && msgs[msgs.length - 1].role === "user" ? msgs : null;
}

type DealRow = {
  pipeline: string; org: string; segment: string; statusId: string; picName: string;
  details: unknown; projectName: string; budgetLocal: number | null; winRate: number | null;
  followUpOn: string | null; endOn: string | null; leadCreatedOn: string | null;
  clientType: string; country: string; leadChannel: string; grantAmount: number | null; grantCurrency: string;
  peakRank: number; updatedAt: Date; picEmail?: string; track?: Track;
};

const LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<string, string>;
const OUTCOME = Object.fromEntries(STATUSES.map((s) => [s.id, s.outcome])) as Record<string, string>;
export const MAX_DEALS = 150;

const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);

/** Counts for every deal; details for the latest 150 open or won ones. `mine` marks the asker's deals (their PIC e-mail itself is never sent). */
export function salesForAi(rows: DealRow[], asker: string | null = null) {
  const byStatus: Record<string, number> = {};
  const byPipeline: Record<string, number> = {};
  const byTrack: Record<string, number> = {};
  for (const r of rows) {
    const l = LABEL[r.statusId] ?? r.statusId;
    byStatus[l] = (byStatus[l] ?? 0) + 1;
    byPipeline[r.pipeline] = (byPipeline[r.pipeline] ?? 0) + 1;
    if (r.track) byTrack[r.track] = (byTrack[r.track] ?? 0) + 1;
  }
  const deals = rows
    .filter((r) => OUTCOME[r.statusId] !== "dropped")
    .sort((a, b) => +b.updatedAt - +a.updatedAt)
    .slice(0, MAX_DEALS)
    .map((r) => {
      const d = (r.details ?? {}) as Record<string, unknown>;
      return Object.fromEntries(Object.entries({
        track: r.track, pipeline: r.pipeline, org: r.org, segment: r.segment || undefined, status: LABEL[r.statusId] ?? r.statusId, pic: r.picName || undefined,
        project: r.projectName || undefined, product: text(d.product, 120), nextSteps: text(d.nextSteps, 240),
        budgetIdr: r.budgetLocal ?? undefined, winRatePct: r.winRate ?? undefined, grant: r.grantAmount ? `${r.grantAmount} ${r.grantCurrency}`.trim() : undefined,
        followUpOn: r.followUpOn ?? undefined, endOn: r.endOn ?? undefined, leadCreatedOn: r.leadCreatedOn ?? undefined,
        clientType: r.clientType || undefined, country: r.country || undefined, leadChannel: r.leadChannel || undefined,
        updated: r.updatedAt.toISOString().slice(0, 10),
        mine: asker && r.picEmail && r.picEmail.toLowerCase() === asker ? true : undefined,
      }).filter(([, v]) => v !== undefined)) as { org: string; status: string; [k: string]: unknown };
    });
  return { total: rows.length, byTrack, byPipeline, byStatus, deals };
}

const LANG_NAME = { en: "English", id: "Indonesian", ko: "Korean" } as const;

export function chatSystemPrompt(lang: keyof typeof LANG_NAME, contextJson: string, asker: { name: string; role: string } | null = null): string {
  return [
    "You are the analyst inside the UD Impact Indonesia team dashboard (IDN Dashboard). The people asking are team members (editors, admins) or guests (viewers, e.g. colleagues at HQ).",
    ...(asker ? [`The person asking is ${asker.name} (${asker.role}). When they say I, me or my, they mean ${asker.name}: their tasks have mine=true in teamTasks, their Sales deals have mine=true in sales.deals, and the next-action owner key that matches their name is theirs. Address them by name now and then.`] : []),
    "The dashboard covers Action AI Track 1, a free online AI course for Indonesian university students (Launchpad LMS plus the older Legacy LMS), its campaign links, the next actions and team tasks computed from its funnel, and the Sales pipeline (clients, partners, RFPs). Every lead has a track, as in the menus: sales (global-led with a potential revenue) or non_sales (the rest, followed up by a PIC); say which one a count covers.",
    "Answer in detail and well: start with a two- or three-sentence answer, then the evidence with the exact numbers, then what to do next (concrete, who and when). Long answers are fine when the question needs them.",
    "Format with Markdown: short headings (##), bullet or numbered lists, **bold** for the key figures, and a table when comparing several items. No HTML.",
    "Use only the data below. Say the cutoff time of figures when it matters. If the data does not answer the question, say what is missing instead of guessing; say 'may' for anything that is a guess.",
    "Rates: give both the count and the percentage. Money: rupiah as Rp with thousands separators.",
    `Answer in ${LANG_NAME[lang]} unless the question is in another language; then answer in that language.`,
    "",
    "DATA (JSON):",
    contextJson,
  ].join("\n");
}
