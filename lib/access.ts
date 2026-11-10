// lib/access.ts — who may open the dashboard and what they may do. Pure: no
// database, no Auth.js, so the sign-in callback, the pages and the server
// actions all apply the same rule.
//
//   Sign-in: a verified Google Workspace account of ALLOWED_DOMAIN. `hd` is the
//   Workspace domain Google puts in the ID token; a personal Gmail account has
//   none, so it is required on top of the e-mail suffix.
//   Roles:   every domain account can view; editors and admins are listed in
//            the members table. Admins manage that list.

export const ALLOWED_DOMAIN = "udimpact.ai";

export type Role = "viewer" | "editor" | "admin";
export type Member = { email: string; role: Exclude<Role, "viewer"> | Role };
export type Action = "view" | "edit" | "admin";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const inDomain = (email: string, domain: string) => normalizeEmail(email).endsWith("@" + domain);

export function isAllowedGoogleProfile(
  profile: { email?: string | null; email_verified?: boolean | null; hd?: string | null },
  domain = ALLOWED_DOMAIN,
): boolean {
  if (!profile.email || profile.email_verified !== true) return false;
  if ((profile.hd ?? "").toLowerCase() !== domain) return false;
  return inDomain(profile.email, domain);
}

/** The role of a signed-in e-mail, or null when it is outside the domain. */
export function roleFor(email: string, members: Member[], domain = ALLOWED_DOMAIN): Role | null {
  if (!inDomain(email, domain)) return null;
  const e = normalizeEmail(email);
  return members.find((m) => normalizeEmail(m.email) === e)?.role ?? "viewer";
}

const RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };
const NEEDS: Record<Action, number> = { view: 1, edit: 2, admin: 3 };

export function can(role: Role | null, action: Action): boolean {
  return role !== null && RANK[role] >= NEEDS[action];
}

export type MemberChangeError = "outside_domain" | "own_role" | "last_admin";

/**
 * Checks one change to the members list. role null = remove (back to viewer).
 * Returns null when allowed. Admins cannot change their own role, so the list
 * can never be left without one by accident.
 */
export function checkMemberChange(
  members: Member[],
  change: { email: string; role: Role | null },
  actorEmail: string,
  domain = ALLOWED_DOMAIN,
): MemberChangeError | null {
  const e = normalizeEmail(change.email);
  if (!inDomain(e, domain)) return "outside_domain";
  if (e === normalizeEmail(actorEmail)) return "own_role";
  const current = members.find((m) => normalizeEmail(m.email) === e);
  const admins = members.filter((m) => m.role === "admin").length;
  if (current?.role === "admin" && change.role !== "admin" && admins <= 1) return "last_admin";
  return null;
}

type Env = Record<string, string | undefined>;

/**
 * "Sign in as…" without Google, for trying roles on a laptop. Only under
 * `next dev` with DEV_LOGIN=1, and never on Vercel, whatever the variables say.
 */
export function devLoginEnabled(env: Env = process.env): boolean {
  return env.NODE_ENV === "development" && env.DEV_LOGIN === "1" && !env.VERCEL;
}

export function allowDevLogin(email: string, env: Env = process.env, domain = ALLOWED_DOMAIN): boolean {
  return devLoginEnabled(env) && inDomain(email, domain);
}

/** Editors and admins before the members table exists (same as the first migration). */
export const SEED_MEMBERS: Member[] = [
  { email: "sandy@udimpact.ai", role: "admin" },
  { email: "dinda@udimpact.ai", role: "editor" },
  { email: "kusuma@udimpact.ai", role: "editor" },
];

/**
 * Open preview: anyone with the link can VIEW (as a viewer) without signing in,
 * for the first deploy before the Google OAuth client exists. Editing and
 * /admin still need a signed-in account. Only PUBLIC_PREVIEW=1 turns it on.
 */
export function publicPreviewEnabled(env: Env = process.env): boolean {
  return env.PUBLIC_PREVIEW === "1";
}
