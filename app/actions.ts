"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { signIn, signOut } from "@/auth";
import { isLang, LANG_COOKIE } from "@/lib/i18n";

export async function setLang(formData: FormData) {
  const lang = formData.get("lang");
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function signInWithGoogle() {
  await signIn("google", { redirectTo: "/" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/signin" });
}

export async function devSignIn(formData: FormData) {
  // The Credentials provider exists only when devLoginEnabled(); otherwise this fails.
  await signIn("dev", { email: String(formData.get("email") ?? ""), redirectTo: "/" });
}
