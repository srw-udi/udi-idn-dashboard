// lib/sales/pillars.ts — the three pillars of what UD Impact offers, and the
// active leads in each. A lead has the pillar a member chose, or none. Pure.
import type { BoardLead } from "./board";
import { potentialIdrOf, potentialOf } from "./home";
import { PILLARS, isActive, type Pillar } from "./lead";

/** What is in each pillar, from the company deck ("Three Pillars Hold Everything We Offer"). Names, so not translated. */
export const PILLAR_SERVICES: Record<Pillar, string[]> = {
  learn: ["UD IMPACT SEA Coach Academy", "Action AI (AI Literacy & Future Ready Talent)", "Coach Engagement", "AI for professionals / Enterprise"],
  build: ["AI Implementation and Solution", "UD Partner & Reseller", "Programs & Hackathons", "AI build clinics"],
  connect: ["SEA - Korea immersion", "Startup exchange", "Ecosystem outreach", "Partner network"],
};
export const isPillar = (v: unknown): v is Pillar => (PILLARS as readonly unknown[]).includes(v);

export function pillarBoard(leads: BoardLead[], rate: number | null) {
  const active = leads.filter((l) => isActive(l.statusId)).sort((a, b) => (potentialOf(b) ?? -1) - (potentialOf(a) ?? -1) || a.org.localeCompare(b.org));
  return {
    pillars: PILLARS.map((id) => {
      const here = active.filter((l) => l.pillar === id);
      return { id, leads: here, potential: here.reduce((a, l) => a + (potentialOf(l) ?? 0), 0), potentialIdr: here.reduce((a, l) => a + (potentialIdrOf(l, rate) ?? 0), 0) };
    }),
    untagged: active.filter((l) => !isPillar(l.pillar)),
  };
}
