// lib/sales/lead.ts — the words and rules of the Indonesia Sales Dashboard
// brief (December 2026): the fields added to a lead, what is active, what is hot. Pure.

export const PILLARS = ["learn", "build", "connect"] as const;
export const PROGRAMS = ["action_ai", "coach_academy", "ai_solution", "immersion", "other"] as const;
export const INDUSTRIES = ["education", "finance", "telecom", "energy", "property", "public", "nonprofit", "other"] as const;
export const LEAD_TYPES = ["sales", "partnership"] as const;
export const DROP_REASONS = ["budget", "timing", "no_reply", "not_fit", "chose_other"] as const;
export const CHANNELS = ["call", "meeting", "email", "whatsapp", "other"] as const;
/** For a client with no number yet, in rupiah. */
export const BUDGET_RANGES = ["lt50", "50_150", "150_500", "gt500"] as const;
export type Pillar = (typeof PILLARS)[number];
export type Industry = (typeof INDUSTRIES)[number];
export type DropReason = (typeof DROP_REASONS)[number];
export type Channel = (typeof CHANNELS)[number];

/** The dropdown fields of the lead form and what each accepts. */
export const CHOICES = {
  pillar: PILLARS, program: PROGRAMS, industry: INDUSTRIES, leadType: LEAD_TYPES, dropReason: DROP_REASONS, budgetRange: BUDGET_RANGES,
} as const;
export type ChoiceField = keyof typeof CHOICES;
export const oneOf = (options: readonly string[], v: string) => v === "" || options.includes(v);

/** Contact, Meeting or Proposal. Won, lost, dropped and nurture are left out, and so are prospects nobody contacted yet. */
export const ACTIVE_STAGES = ["contacted", "meeting", "proposal"] as const;
export const isActive = (statusId: string) => (ACTIVE_STAGES as readonly string[]).includes(statusId);

export const HOT_FROM = 40;
export const WARM_FROM = 20;
export type Temp = "hot" | "warm" | "cool";
/** Hot = 40% or higher at Meeting or Proposal. Null when there is no win rate, or the lead is not active. */
export function tempOf(d: { statusId: string; winRate: number | null }): Temp | null {
  if (!isActive(d.statusId) || d.winRate === null) return null;
  if (d.winRate >= HOT_FROM && d.statusId !== "contacted") return "hot";
  return d.winRate >= WARM_FROM ? "warm" : "cool";
}

/** Sales or partnership; until someone sets it, the Partners list means partnership. */
export const leadTypeOf = (d: { leadType: string; pipeline: string }) => d.leadType || (d.pipeline === "partners" ? "partnership" : "sales");

const CLOSED = ["won", "lose", "drop", "nurture"];
type Closing = { winRate: number | null; endOn: string | null; dropReason: string };
/**
 * What a stage brings with it: won = 100%, a closed lead gets an end date, a
 * reason belongs to a drop only. Reopened (`from` was closed): the end date goes,
 * and so does the 100% that came with won.
 */
export function closing(statusId: string, d: Closing, today: string, from = ""): Closing {
  const reopened = CLOSED.includes(from) && !CLOSED.includes(statusId);
  return {
    winRate: statusId === "won" ? 100 : from === "won" && d.winRate === 100 ? null : d.winRate,
    endOn: CLOSED.includes(statusId) ? d.endOn ?? today : reopened ? null : d.endOn,
    dropReason: statusId === "drop" ? d.dropReason : "",
  };
}
