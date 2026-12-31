// lib/sales/war.ts — the radar on the Sales home page: which active leads are
// closest to a deal, which are hot, and which need someone now. Pure.
import { addDays, daysBetween, type BoardLead } from "./board";
import { potentialOf } from "./home";
import { isActive, tempOf } from "./lead";

/** "Closing soon" is this many days ahead, or a closing date that passed. */
export const SOON_DAYS = 14;

/** x, y and size are percent of the radar's width; the middle (50, 50) is a deal. */
export type WarLead = BoardLead & { hot: boolean; lateDays: number; soon: boolean; x: number; y: number; size: number };

const SMALL = 5.4, LARGE = 9.5;
const NEAR = 9, FAR = 40, EDGE = 44.5;   // distance from the middle at 100%, at 0%, and without a win rate
/** Distance from the middle for a win rate; the rings use it too. */
export const radiusOf = (win: number | null) => (win === null ? EDGE : FAR - (FAR - NEAR) * (win / 100));

const ANGLES = Array.from({ length: 128 }, (_, i) => ((i * 360 / 128 - 55) * Math.PI) / 180);
const round = (n: number) => Math.round(n * 100) / 100;

export function warRoom(leads: BoardLead[], today: string): WarLead[] {
  const active = leads.filter((l) => isActive(l.statusId)).sort((a, b) =>
    (b.winRate ?? -1) - (a.winRate ?? -1) || (potentialOf(b) ?? -1) - (potentialOf(a) ?? -1) || (b.krw ?? 0) - (a.krw ?? 0) || a.org.localeCompare(b.org) || a.id.localeCompare(b.id));
  const max = Math.max(1, ...active.map((l) => l.krw ?? 0));
  const fit = active.length > 16 ? 0.75 : 1;   // a full radar gets smaller dots
  const placed: { x: number; y: number }[] = [];
  return active.map((l) => {
    // the direction means nothing, so each dot takes the emptiest one
    const r = radiusOf(l.winRate);
    let best = { x: 50, y: 50 }, room = -1;
    for (const a of ANGLES) {
      const p = { x: round(50 + r * Math.cos(a)), y: round(50 + r * Math.sin(a)) };
      const gap = placed.length ? Math.min(...placed.map((q) => Math.hypot(p.x - q.x, p.y - q.y))) : 0;
      if (gap > room + 0.01) { best = p; room = gap; }
    }
    placed.push(best);
    return {
      ...l, ...best, size: round(fit * (SMALL + (LARGE - SMALL) * Math.sqrt((l.krw ?? 0) / max))),
      hot: tempOf(l) === "hot",
      lateDays: l.followUpOn && l.followUpOn < today ? daysBetween(l.followUpOn, today) : 0,
      soon: !!l.closeOn && l.closeOn <= addDays(today, SOON_DAYS),
    };
  });
}

/** The leads that need someone now, the most urgent first. */
export function doFirst(war: WarLead[]): WarLead[] {
  const rank = (l: WarLead) => (l.hot && l.lateDays ? 0 : l.soon && l.lateDays ? 1 : l.soon ? 2 : 3);
  return war.filter((l) => l.lateDays > 0 || l.soon).sort((a, b) => rank(a) - rank(b) || (potentialOf(b) ?? -1) - (potentialOf(a) ?? -1) || b.lateDays - a.lateDays);
}
