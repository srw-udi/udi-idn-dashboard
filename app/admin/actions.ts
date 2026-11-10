"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { checkMemberChange, normalizeEmail } from "@/lib/access";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";

const done = (q: string) => {
  revalidatePath("/admin");
  redirect(`/admin?${q}`);
};

/** Add a member or change their role. role = editor | admin. */
export async function saveMember(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const role = String(formData.get("role") ?? "");
  if (role !== "editor" && role !== "admin") return done("err=bad_role");
  const err = checkMemberChange(await listMembers(), { email, role }, actor.email);
  if (err) return done(`err=${err}`);
  await prisma.member.upsert({
    where: { email },
    create: { email, role, addedBy: actor.email },
    update: { role },
  });
  done("ok=1");
}

/** Remove a member: they go back to viewer. */
export async function removeMember(formData: FormData) {
  const actor = await requireRole("admin");
  if (!hasDashboardDb()) return done("err=no_db");
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const err = checkMemberChange(await listMembers(), { email, role: null }, actor.email);
  if (err) return done(`err=${err}`);
  await prisma.member.deleteMany({ where: { email } });
  done("ok=1");
}
