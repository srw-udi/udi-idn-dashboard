// /tabs — old link to the draft's tabs; they now live at /map, /projects, …
import { hiddenTabs, topTabs } from "@/lib/settings";
import { homeHref } from "@/lib/tabs";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const [hidden, top] = await Promise.all([hiddenTabs(), topTabs()]);
  return Response.redirect(new URL(homeHref(hidden, top.order), req.url), 307);
}
