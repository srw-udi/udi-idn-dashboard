// lib/launchpad/api.ts — the Launchpad platform API (read-only numbers, no
// person), here only GET /campaigns. Bearer key from LAUNCHPAD_API_KEY,
// server-side only. Kept for an hour: link opens move slowly and the funnel
// beside them is counted twice a day anyway.
import { unstable_cache } from "next/cache";
import { groupByCode, launchpadApi, parseCampaignList, type Campaign, type CampaignLink } from "@/lib/kpi/campaigns";

async function fetchCampaigns(): Promise<CampaignLink[]> {
  const cfg = launchpadApi();
  if (!cfg) throw new Error("LAUNCHPAD_API_URL / LAUNCHPAD_API_KEY not set");
  const res = await fetch(`${cfg.url}/campaigns`, {
    headers: { Authorization: `Bearer ${cfg.key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Launchpad API answered ${res.status}`);
  const list = parseCampaignList(await res.json().catch(() => null));
  // Thrown, not returned: unstable_cache must not keep a failed read for an hour.
  if (!list) throw new Error("Launchpad API: /campaigns was not a list");
  return list;
}

const cached = unstable_cache(fetchCampaigns, ["launchpad-campaigns-v1"], { revalidate: 3600, tags: ["launchpad-campaigns"] });

/** Campaigns grouped by code (lib/kpi/campaigns.ts groupByCode): links sharing a code across programs are one. */
export type CampaignLinks = { state: "off" } | { state: "failed" } | { state: "ok"; list: Campaign[] };

/** The campaign links, or why there are none. Never throws: the page shows the rest. */
export async function campaignLinks(): Promise<CampaignLinks> {
  if (!launchpadApi()) return { state: "off" };
  try {
    return { state: "ok", list: groupByCode(await cached()) };
  } catch (e) {
    console.error("kpi: Launchpad campaigns failed", e);
    return { state: "failed" };
  }
}
