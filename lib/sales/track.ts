// lib/sales/track.ts — which of the two menus an account belongs to, Sales or
// Non-Sales. This file is the only place with the rule. Pure.
//
//   Sales      global-led (the lead is in HQ's sheet) and either it has a
//              potential revenue (budget and win rate) or its type is "sales"
//   Non-Sales  everything else, Indonesia-led leads included (for now)
//
// A choice by hand (sales_deals.track) wins over the rule; uploads never write
// that column. The leads of one company share one track: a choice by hand on any
// of them counts for all, and otherwise one Sales lead makes the company Sales.

export const TRACKS = ["sales", "non_sales"] as const;
export type Track = (typeof TRACKS)[number];
export const isTrack = (v: unknown): v is Track => (TRACKS as readonly unknown[]).includes(v);

/** The menu of a track: its tab in the sidebar, and its address. */
export const TRACK_TAB = { sales: "sales", non_sales: "non-sales" } as const;
export const trackHref = (t: Track) => `/${TRACK_TAB[t]}`;
export const otherTrack = (t: Track): Track => (t === "sales" ? "non_sales" : "sales");

/** track: "" = by the rule. global: in HQ's sheet. potential: has a budget and a win rate. */
export type TrackLead = { id: string; org: string; track: string; leadType: string; global: boolean; potential: boolean };

/** The rule, for one lead nobody chose a track for. */
export const autoTrack = (l: Pick<TrackLead, "global" | "potential" | "leadType">): Track =>
  l.global && (l.potential || l.leadType === "sales") ? "sales" : "non_sales";

export const companyKey = (org: string) => org.toLowerCase().replace(/\s+/g, " ").trim();

function companyTracks(leads: readonly TrackLead[]): Map<string, Track> {
  const by = new Map<string, TrackLead[]>();
  for (const l of leads) by.set(companyKey(l.org), [...(by.get(companyKey(l.org)) ?? []), l]);
  return new Map([...by].map(([org, own]) => {
    const chosen = own.map((l) => l.track).filter(isTrack);
    const votes = chosen.length ? chosen : own.map(autoTrack);
    return [org, votes.includes("sales") ? "sales" : "non_sales"];
  }));
}

/** Every lead's track, by id. */
export function tracksOf(leads: readonly TrackLead[]): Map<string, Track> {
  const company = companyTracks(leads);
  return new Map(leads.map((l) => [l.id, company.get(companyKey(l.org))!]));
}

/** A contact is on the track of its company; one whose company has no account goes by its own type. */
export function contactTracks(contacts: readonly { id: string; org: string; kind: string }[], leads: readonly TrackLead[]): Map<string, Track> {
  const company = companyTracks(leads);
  return new Map(contacts.map((c) => [c.id, (companyKey(c.org) && company.get(companyKey(c.org))) || (c.kind === "revenue" ? "sales" : "non_sales")]));
}

/** Where a form may lead back to: one of the two lists, never another address. */
export const listOf = (raw: string | undefined): string | null => (raw && /^\/(non-)?sales(\?|$)/.test(raw) ? raw : null);
