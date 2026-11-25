// lib/kpi/links-store.ts — the campaign links an admin chose in /admin, each with
// its funnel and next actions (lib/kpi/actions.ts linkScopes). Shared by the
// Next actions view and the AI suggestions (lib/kpi/advice-store.ts), so both
// show the same links. Without the Launchpad API, or when the sign-up days do
// not add up to the funnel, there are none.
import { campaignLinks } from "@/lib/launchpad/api";
import { trackedCampaignCodes } from "@/lib/settings";
import { actionScopes, linkScopes } from "./actions";
import { trackedCampaigns } from "./campaigns";
import type { Run } from "./run";

export type LinkScope = ReturnType<typeof linkScopes>[number];

export async function trackedLinkScopes(run: Run): Promise<LinkScope[]> {
  if (!actionScopes(run.quality, run.cohort).camp) return [];   // the rows do not add up (or no live rows)
  const [links, tracked] = await Promise.all([campaignLinks(), trackedCampaignCodes()]);
  if (links.state !== "ok") return [];
  const chosen = trackedCampaigns(links.list, tracked.codes).flatMap(({ link }) => (link ? [link] : []));
  return linkScopes(run.cohort, chosen);
}
