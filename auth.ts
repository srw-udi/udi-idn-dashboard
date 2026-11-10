// auth.ts — Google sign-in, limited to the udimpact.ai Workspace.
//
//   `hd` in the request only pre-selects the domain on Google's screen; the
//   signIn callback is what enforces it (lib/access.ts). The OAuth consent
//   screen should also be set to "Internal" in Google Cloud, so Google itself
//   refuses other accounts. Roles are not put in the token: they are read from
//   the members table on every request, so an admin's change applies at once.
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { ALLOWED_DOMAIN, allowDevLogin, devLoginEnabled, isAllowedGoogleProfile, normalizeEmail, publicPreviewEnabled } from "@/lib/access";

// Local only (lib/access.ts devLoginEnabled): sign in as any udimpact.ai e-mail, no password.
const devLogin = Credentials({
  id: "dev",
  credentials: { email: {} },
  authorize(c) {
    const email = normalizeEmail(String(c?.email ?? ""));
    return allowDevLogin(email) ? { id: email, email, name: email } : null;
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({ authorization: { params: { hd: ALLOWED_DOMAIN, prompt: "select_account" } } }),
    ...(devLoginEnabled() ? [devLogin] : []),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    signIn({ account, profile, user }) {
      if (account?.provider === "dev") return allowDevLogin(user?.email ?? "");
      return account?.provider === "google" && !!profile && isAllowedGoogleProfile(profile);
    },
    // Used by proxy.ts: any signed-in session passes (or anyone in an open
    // preview); pages and actions check the role themselves.
    authorized({ auth }) {
      return publicPreviewEnabled() || !!auth?.user?.email;
    },
  },
});
