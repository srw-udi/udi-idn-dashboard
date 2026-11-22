import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { dummyViewOf } from "@/lib/tabs";

export const dynamic = "force-dynamic";

/** Only checks the tab exists and is shown; the layout draws it. */
export default async function DummyView({ params }: { params: Promise<{ view: string }> }) {
  if (!dummyViewOf((await params).view, await hiddenTabs())) notFound();
  return null;
}
