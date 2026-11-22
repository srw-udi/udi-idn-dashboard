// /tabs — old link to the draft's tabs; they now live at /map, /projects, …
import { hiddenTabs } from "@/lib/settings";
import { homeHref } from "@/lib/tabs";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return Response.redirect(new URL(homeHref(await hiddenTabs()), req.url), 307);
}
