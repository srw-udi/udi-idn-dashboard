// auth.ts — Google sign-in, limited to the udimpact.ai Workspace.
//
//   `hd` in the request only pre-selects the domain on Google's screen; the
//   signIn callback is what enforces it (lib/access.ts). The OAuth consent
//   screen should also be set to "Internal" in Google Cloud, so Google itself
//   refuses other accounts. Roles are not put in the token: they are read from
//   the members table on every request, so an admin's change applies at once.
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { ALLOWED_DOMAIN, isAllowedGoogleProfile } from "@/lib/access";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google({ authorization: { params: { hd: ALLOWED_DOMAIN, prompt: "select_account" } } })],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === "google" && !!profile && isAllowedGoogleProfile(profile);
    },
    // Used by proxy.ts: any signed-in session passes; pages check the role.
    authorized({ auth }) {
      return !!auth?.user?.email;
    },
  },
});
