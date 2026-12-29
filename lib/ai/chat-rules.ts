// lib/ai/chat-rules.ts — the dashboard chat's history (the newest chats per
// person, kept in chat_threads: 5 for members and 3 for guests unless an admin
// sets other numbers), who may ask (members always; guests, i.e. viewers, unless
// an admin turns them off), who is asking (a name from the e-mail), and the
// daily limits in rupiah that admins set in /admin (app_settings "chat_caps": a
// default for members, one for guests, a figure per person; admins have none).
//
// Pure: no Prisma, no fetch.
import { canSeeTab, type SalesTabs } from "@/lib/sales/tabs";
import { TRACKS, TRACK_TAB, type Track } from "@/lib/sales/track";
import { PIPELINES, type PipelineKind } from "@/lib/sales/parse";

export const MAX_THREADS = 5;
export const GUEST_THREADS = 3;
export const KEEP_MAX = 20;

/** "dinda.ayu@udimpact.ai" → "Dinda Ayu". */
export function nameFromEmail(email: string): string {
  return email.split("@")[0].split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/** The ids beyond the newest MAX_THREADS. */
export function threadsToDrop(threads: { id: string; updatedAt: Date }[], max = MAX_THREADS): string[] {
  return [...threads].sort((a, b) => +b.updatedAt - +a.updatedAt).slice(max).map((t) => t.id);
}

export const threadTitle = (q: string) => q.replace(/\s+/g, " ").trim().slice(0, 60);

export type Caps = {
  defaultIdr: number | null;              // members' daily limit; null = none
  people: Record<string, number>;         // one member's own limit
  guestsOn: boolean;                      // viewers may use the chat (default on)
  guestIdr: number | null;                // guests' daily limit; null = the members' default
  keepMember: number;                     // chats kept per member
  keepGuest: number;                      // chats kept per guest
};

const okIdr = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const okKeep = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= KEEP_MAX;

export function parseCaps(value: string | null): Caps {
  const empty: Caps = { defaultIdr: null, people: {}, guestsOn: true, guestIdr: null, keepMember: MAX_THREADS, keepGuest: GUEST_THREADS };
  if (!value) return empty;
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { return empty; }
  const r = raw as { defaultIdr?: unknown; people?: Record<string, unknown>; guestsOn?: unknown; guestIdr?: unknown; keepMember?: unknown; keepGuest?: unknown } | null;
  if (!r || typeof r !== "object") return empty;
  const people = Object.fromEntries(Object.entries(r.people && typeof r.people === "object" ? r.people : {}).filter(([, v]) => okIdr(v))) as Record<string, number>;
  return {
    defaultIdr: okIdr(r.defaultIdr) ? r.defaultIdr : null, people,
    guestsOn: r.guestsOn !== false,
    guestIdr: okIdr(r.guestIdr) ? r.guestIdr : null,
    keepMember: okKeep(r.keepMember) ? r.keepMember : MAX_THREADS,
    keepGuest: okKeep(r.keepGuest) ? r.keepGuest : GUEST_THREADS,
  };
}

const isGuest = (role: string) => role !== "editor" && role !== "admin";

/** Members (editors, admins) always; guests (viewers) unless an admin turned them off. */
export const chatAllowed = (caps: Caps, role: string) => !isGuest(role) || caps.guestsOn;

/** A person's daily limit in rupiah, or null for none. Admins have none; guests have the guests' limit, else the members' default. */
export function capFor(caps: Caps, email: string, role: string): number | null {
  if (role === "admin") return null;
  if (isGuest(role)) return caps.guestIdr ?? caps.defaultIdr;
  return caps.people[email] ?? caps.defaultIdr;
}

/** How many chats this person keeps in History. */
export const keepFor = (caps: Caps, role: string) => (isGuest(role) ? caps.keepGuest : caps.keepMember);

/** "3" → 3; blank → null (back to the default); 1–20 only. */
export function parseKeepForm(v: string): { ok: true; n: number | null } | { ok: false } {
  const s = v.trim();
  if (!s) return { ok: true, n: null };
  if (!/^\d+$/.test(s)) return { ok: false };
  const n = Number(s);
  return okKeep(n) ? { ok: true, n } : { ok: false };
}

/** The menus whose leads a guest's chat may use; null = both, for members. */
export function tracksFor(hiddenTop: readonly string[], guest: boolean): Track[] | null {
  return guest ? TRACKS.filter((t) => !hiddenTop.includes(TRACK_TAB[t])) : null;
}

/**
 * A guest's chat answers from what a guest can open: the Sales pipelines whose
 * list (clients, partners, RFPs) is not members-only, none when the Sales
 * and Non-Sales menus are both hidden. Members get every pipeline (null = no filter).
 */
export function salesScope(hiddenTop: readonly string[], tabs: SalesTabs, guest: boolean): PipelineKind[] | null {
  if (!guest) return null;
  if (tracksFor(hiddenTop, guest)?.length === 0) return [];
  return canSeeTab(tabs, "accounts", false) ? [...PIPELINES] : [];
}

/** Before a question. Without a rupiah rate the spend is unknown in rupiah, so a limit cannot apply (noRate). */
export function capCheck(capIdr: number | null, todayIdr: number, rateSet: boolean): { allowed: boolean; remainingIdr: number | null; noRate?: true } {
  if (capIdr === null) return { allowed: true, remainingIdr: null };
  if (!rateSet) return { allowed: true, remainingIdr: null, noRate: true };
  const remainingIdr = Math.max(0, capIdr - todayIdr);
  return { allowed: remainingIdr > 0, remainingIdr };
}

/** "5.000", "12 500" → rupiah; blank → null (use the default / no default). */
export function parseCapForm(v: string): { ok: true; idr: number | null } | { ok: false } {
  const s = v.replace(/[\s.]/g, "").replace(/^Rp/i, "");
  if (!s) return { ok: true, idr: null };
  return /^\d+$/.test(s) ? { ok: true, idr: Number(s) } : { ok: false };
}
