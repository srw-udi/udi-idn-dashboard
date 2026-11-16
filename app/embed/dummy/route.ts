// /embed/dummy — the v0.3 HTML draft (business map, projects, sales, …) for the
// frame under the app's own tab bar (components/DummyFrame.tsx). Same access
// rule as the rest. Its data is dummy and the page says so. In embed mode it
// hides its own header and tab row; tabs hidden in /admin are left out.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { publicPreviewEnabled } from "@/lib/access";
import { currentUser } from "@/lib/session";
import { hiddenTabs } from "@/lib/settings";
import { injectHiddenTabs } from "@/lib/tabs";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await currentUser()) && !publicPreviewEnabled()) {
    return Response.redirect(new URL("/signin", req.url), 307);
  }
  const html = await readFile(path.join(process.cwd(), "legacy/common-metrics-v03.html"), "utf8");
  return new Response(injectHiddenTabs(html, await hiddenTabs(), { embed: true }), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" },
  });
}
