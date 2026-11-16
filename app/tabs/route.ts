// /tabs — the other tabs of the v0.3 HTML draft (priorities, business map,
// projects, sales, sprint, definitions), served as they are, behind the same
// access rule as the rest. Their data is dummy and the page says so; its
// Action AI tab links back to the live page at "/". Tabs hidden in /admin
// (Priorities and Sprint by default) are left out.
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
  return new Response(injectHiddenTabs(html, await hiddenTabs()), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex" },
  });
}
