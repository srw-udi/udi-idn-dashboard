// lib/kpi/advice.ts — the AI read of the next actions on the Action AI page.
//
//   The losses, their order, priority and owner stay computed (lib/kpi/combine.ts
//   rankIssues → lib/kpi/actions.ts nextActions): the model never decides what
//   the numbers are. After each official Slack post (10:00 and 17:00 KST) it
//   writes a short summary and, for every computed action, a concrete
//   suggestion for this week, in EN, ID and KO. One row per post in ai_advice
//   (lib/kpi/advice-store.ts). Without a usable reply the page keeps the
//   standard suggestions in lib/i18n.
//
//   Only aggregates go to the model: funnel totals, people lost per step,
//   7-day counts. No person, no e-mail.
//
//   Campaign links chosen in /admin get their own actions, keys "link:CODE:issue".
//
// Pure: no Prisma, no fetch.
import type { Action, Owner } from "./actions";
import type { Combined } from "./combine";
import type { Scope } from "./tasks";

export const ADVICE_LANGS = ["en", "id", "ko"] as const;
export type AdviceLang = (typeof ADVICE_LANGS)[number];
type Tri = Record<AdviceLang, string>;
/** items key = "scope:issue", e.g. "all:start". */
export type Advice = { summary: Tri; items: Record<string, Tri> };

const CAP = { summary: 800, item: 500 } as const;

const MEANING: Record<string, string> = {
  start: "signed up but never started a lesson",
  s1: "started but stopped in Session 1 (never reached Session 2)",
  mid: "reached Session 2 but did not finish the course",
  out: "completed with a certificate but have no project link that opens as a working app",
};
const TEAM: Record<Owner, string> = { dinda: "Marketing", kusuma: "Education & Content", sandy: "Operations & Partnerships" };

type Counts = { join: number; start: number; complete: number };
type ScopeIn = { combined: Combined; actions: Action[] };

const funnelOf = (c: Combined) => ({
  signups: c.signups.total, started: c.starters.total, reachedSession2: c.reachedS2.total,
  finished: c.finishers.total, completedWithCertificate: c.completers.total, workingProjectLink: c.validCompleters.total,
});

type LinkIn = ScopeIn & { code: string; label: string | null };

export function adviceInput(a: { t: string; all: ScopeIn; camp: ScopeIn | null; links: LinkIn[]; last7: Counts | null; previousSummary: string | null }) {
  const rows = (scope: Scope, s: ScopeIn | null) => (s?.actions ?? []).map((x) => ({
    key: `${scope}:${x.id}`, scope, step: MEANING[x.id], lost: x.n, of: x.base, lostRate: Math.round(x.rate * 1000) / 10,
    priority: x.priority, team: TEAM[x.owner],
  }));
  return {
    cutoffUtc: a.t,
    funnel: {
      all: funnelOf(a.all.combined), camp: a.camp ? funnelOf(a.camp.combined) : null,
      links: a.links.map((l) => ({ code: l.code, label: l.label, ...funnelOf(l.combined) })),
    },
    actions: [...rows("all", a.all), ...rows("camp", a.camp), ...a.links.flatMap((l) => rows(`link:${l.code}`, l))],
    last7Days: a.last7,
    previousSummary: a.previousSummary,
  };
}
export type AdviceInput = ReturnType<typeof adviceInput>;

export function advicePrompt(input: AdviceInput): { system: string; user: string } {
  const keys = input.actions.map((a) => a.key);
  const system = [
    "You advise the Indonesia team of Action AI Track 1, a free online AI course for Indonesian university students (mostly on phones), on the Launchpad LMS plus the older Legacy LMS.",
    "The funnel: sign up → start a lesson → reach Session 2 → finish the course → complete with a certificate → submit a project link that works.",
    "funnel.all is everyone; funnel.camp (when present) is only people who signed up since the internship campaign began; funnel.links are the people who signed up through one campaign link each (code and label, e.g. a referral challenge), with keys link:CODE:step. Small link funnels (a few dozen people) call for direct, personal follow-up rather than broad campaigns. last7Days counts new sign-ups, starters and completers in the last 7 days.",
    "The actions are already computed and ranked by people lost; keep their order and do not add, merge or drop any.",
    "Write: summary (2–3 sentences: where the most people are lost right now, and the one thing that matters most this week; mention a change versus previousSummary when it is given) and, for every action key, one suggestion (1–2 sentences) the named team can do this week, concrete and specific to the numbers.",
    "Use only the numbers given. Say 'may' when something is a guess. No greetings, no emoji, no markdown.",
    `Answer as JSON: {"summary": {"en": "…", "id": "…", "ko": "…"}, "items": {${keys.map((k) => `"${k}": {"en": "…", "id": "…", "ko": "…"}`).join(", ")}}} — the same text in English, Indonesian and Korean.`,
  ].join("\n");
  return { system, user: JSON.stringify(input) };
}

function tri(v: unknown, cap: number): Tri | null {
  if (!v || typeof v !== "object") return null;
  const out = {} as Tri;
  for (const l of ADVICE_LANGS) {
    const s = (v as Record<string, unknown>)[l];
    if (typeof s !== "string" || !s.trim()) return null;
    out[l] = s.trim().slice(0, cap);
  }
  return out;
}

/** The model's JSON, or null unless the summary and every action have all three languages. Invented keys are dropped. */
export function parseAdviceReply(raw: unknown, input: AdviceInput): Advice | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { summary?: unknown; items?: Record<string, unknown> };
  const summary = tri(r.summary, CAP.summary);
  if (!summary || !r.items || typeof r.items !== "object") return null;
  const items: Record<string, Tri> = {};
  for (const { key } of input.actions) {
    const t = tri(r.items[key], CAP.item);
    if (!t) return null;
    items[key] = t;
  }
  return { summary, items };
}

/** The AI suggestion for one action, or null to show the standard text. */
export function adviceText(a: Advice | null, scope: Scope, issueId: string, lang: AdviceLang): string | null {
  return a?.items[`${scope}:${issueId}`]?.[lang] ?? null;
}

export const RETRY_MS = 10 * 60 * 1000;

/**
 * Once per Slack post: no row yet, or a try that failed or never finished more
 * than 10 minutes ago. `force` (an admin's "generate now") also asks again over
 * a ready or failed row, but never beside a try that is still running.
 */
export function shouldGenerate(row: { status: string; updatedAt: Date } | null, now: Date, opts: { force?: boolean } = {}): boolean {
  if (!row) return true;
  const old = now.getTime() - row.updatedAt.getTime() >= RETRY_MS;
  if (row.status === "pending") return old;
  if (opts.force) return true;
  return row.status !== "ready" && old;
}
