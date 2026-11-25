// lib/ai/chat-rules.ts — the dashboard chat's history (the newest 5 chats per
// person, kept in chat_threads), who is asking (a name from the e-mail), and
// the daily limits in rupiah that admins set in /admin (app_settings
// "chat_caps": a default for members, a figure per person; admins have none).
//
// Pure: no Prisma, no fetch.

export const MAX_THREADS = 5;

/** "dinda.ayu@udimpact.ai" → "Dinda Ayu". */
export function nameFromEmail(email: string): string {
  return email.split("@")[0].split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/** The ids beyond the newest MAX_THREADS. */
export function threadsToDrop(threads: { id: string; updatedAt: Date }[], max = MAX_THREADS): string[] {
  return [...threads].sort((a, b) => +b.updatedAt - +a.updatedAt).slice(max).map((t) => t.id);
}

export const threadTitle = (q: string) => q.replace(/\s+/g, " ").trim().slice(0, 60);

export type Caps = { defaultIdr: number | null; people: Record<string, number> };

const okIdr = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function parseCaps(value: string | null): Caps {
  const empty: Caps = { defaultIdr: null, people: {} };
  if (!value) return empty;
  let raw: unknown;
  try { raw = JSON.parse(value); } catch { return empty; }
  const r = raw as { defaultIdr?: unknown; people?: Record<string, unknown> } | null;
  if (!r || typeof r !== "object") return empty;
  const people = Object.fromEntries(Object.entries(r.people && typeof r.people === "object" ? r.people : {}).filter(([, v]) => okIdr(v))) as Record<string, number>;
  return { defaultIdr: okIdr(r.defaultIdr) ? r.defaultIdr : null, people };
}

/** A person's daily limit in rupiah, or null for none. Admins have none. */
export function capFor(caps: Caps, email: string, role: string): number | null {
  if (role === "admin") return null;
  return caps.people[email] ?? caps.defaultIdr;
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
