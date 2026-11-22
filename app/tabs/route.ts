// /tabs — old link to the draft's tabs; they now live at /map, /projects, …
import { hiddenTabs } from "@/lib/settings";
import { visibleDummyViews } from "@/lib/tabs";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const first = visibleDummyViews(await hiddenTabs())[0];
  return Response.redirect(new URL(first ? `/${first}` : "/", req.url), 307);
}
