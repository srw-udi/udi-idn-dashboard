// lib/session.ts — the signed-in user and their role, for pages and actions.
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { SEED_MEMBERS, can, normalizeEmail, publicPreviewEnabled, roleFor, type Action, type Member, type Role } from "@/lib/access";

/** False until DATABASE_URL is set: members are then the seed list, read-only. */
export const hasDashboardDb = () => !!process.env.DATABASE_URL;

export const listMembers = cache(async (): Promise<Member[]> => {
  if (!hasDashboardDb()) return SEED_MEMBERS;
  return (await prisma.member.findMany({ orderBy: { email: "asc" } })).map((m) => ({ email: m.email, role: m.role as Role }));
});

export const currentUser = cache(async (): Promise<{ email: string; role: Role } | null> => {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;
  const role = roleFor(email, await listMembers());
  return role ? { email: normalizeEmail(email), role } : null;
});

export type Viewer = { email: string; role: Role; anonymous?: boolean };

/**
 * Redirects to sign-in without a session; 403 when the role is too low. In an
 * open preview (PUBLIC_PREVIEW=1) viewing works without one, nothing else does.
 */
export async function requireRole(action: Action): Promise<Viewer> {
  const user = await currentUser();
  if (!user && action === "view" && publicPreviewEnabled()) return { email: "", role: "viewer", anonymous: true };
  if (!user) redirect("/signin");
  if (!can(user.role, action)) forbidden();
  return user;
}
