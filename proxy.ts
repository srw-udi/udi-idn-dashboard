// Next 16 proxy — sends anyone without a session to /signin. Pages and server
// actions still check the role themselves (lib/session.ts).
export { auth as proxy } from "@/auth";

export const config = {
  matcher: ["/((?!api/auth|api/warm|signin|udimpact-logo.svg|_next/static|_next/image|favicon.ico).*)"],
};
