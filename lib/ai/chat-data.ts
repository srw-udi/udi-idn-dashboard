// lib/ai/chat-data.ts — the data the dashboard chat answers from, gathered on
// the server for each question: the Action AI figures at the official Slack
// post (funnel, KPIs, the internship campaign, the tracked campaign links with
// their link numbers), the next actions and the latest AI summary, the team's
// open tasks, and the Sales pipeline without contact details
// (lib/ai/chat-context.ts salesForAi). Anything that fails is left out with a
// note, so the chat can say what it does not know.
import { prisma } from "@/lib/db";
import { hasDashboardDb } from "@/lib/session";
import { latestRun } from "@/lib/kpi/run";
import { kpis } from "@/lib/kpi/combine";
import { actionScopes, lastDays, CAMPAIGN_START, type ActionScope } from "@/lib/kpi/actions";
import { trackedLinkScopes } from "@/lib/kpi/links-store";
import { adviceFor } from "@/lib/kpi/advice-store";
import { listTasks } from "@/lib/kpi/tasks-store";
import { trendMatches, weekToDate } from "@/lib/kpi/trend";
import { campaignLinks } from "@/lib/launchpad/api";
import { utcToKst } from "@/lib/format";
import { salesForAi } from "./chat-context";
import { trackLeads } from "@/lib/sales/store";
import { tracksOf, type Track } from "@/lib/sales/track";

const funnel = (s: ActionScope) => ({
  signups: s.combined.signups.total, started: s.combined.starters.total, reachedSession2: s.combined.reachedS2.total,
  finishedCourse: s.combined.finishers.total, completedWithCertificate: s.combined.completers.total,
});
const actions = (s: ActionScope) => s.actions.map((a) => ({ loss: a.id, lost: a.n, of: a.base, ratePct: Math.round(a.rate * 1000) / 10, priority: a.priority, owner: a.owner }));

/**
 * `asker` (lower-cased e-mail) marks their own tasks and deals as mine; no e-mail
 * is put in the data. `scope.pipelines` limits Sales to those pipelines (a
 * guest: the lists open to guests; none leaves Sales out); null = all.
 */
export async function chatData(asker: string | null = null, scope: { pipelines: string[] | null; tracks: Track[] | null } = { pipelines: null, tracks: null }): Promise<Record<string, unknown>> {
  const missing: string[] = [];
  const quiet = <T,>(what: string) => (e: unknown): T | null => { console.error(`chat: ${what} failed`, e); missing.push(what); return null; };

  const [run, links, tasks, rows] = await Promise.all([
    latestRun().catch(quiet<Awaited<ReturnType<typeof latestRun>>>("Action AI figures")),
    campaignLinks(),
    hasDashboardDb() ? listTasks().catch(quiet<Awaited<ReturnType<typeof listTasks>>>("team tasks")) : null,
    hasDashboardDb() && scope.pipelines?.length !== 0 ? prisma.salesDeal.findMany({
      where: { archivedAt: null, ...(scope.pipelines ? { pipeline: { in: scope.pipelines } } : {}) },
      select: { id: true, pipeline: true, org: true, segment: true, statusId: true, picName: true, details: true, projectName: true, budgetLocal: true, winRate: true,
        followUpOn: true, endOn: true, leadCreatedOn: true, clientType: true, country: true, leadChannel: true, grantAmount: true, grantCurrency: true, peakRank: true, updatedAt: true, picEmail: true },
    }).then(async (all) => {
      const on = tracksOf(await trackLeads());
      return all.flatMap(({ id, ...d }) => { const track = on.get(id); return track && (!scope.tracks || scope.tracks.includes(track)) ? [{ ...d, track }] : []; });
    }).catch(quiet<never[]>("Sales deals")) : null,
  ]);

  const out: Record<string, unknown> = {};
  if (run) {
    const scopes = actionScopes(run.quality, run.cohort);
    const k = kpis(scopes.all.combined);
    const pct = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 10);
    const trend = run.trend && trendMatches(run.trend, run.quality.launchpad) ? run.trend : null;
    const day = utcToKst(run.t).slice(0, 10);
    const [linkScopes, advice] = await Promise.all([
      trackedLinkScopes(run).catch(quiet<never[]>("campaign link funnels")),
      adviceFor(run.t).catch(quiet<null>("AI summary")),
    ]);
    out.actionAi = {
      figuresAsOfKst: utcToKst(run.t), source: run.source === "live" ? "Launchpad live + fixed Legacy LMS values" : "fixed Data Labs values",
      allTime: { funnel: funnel(scopes.all), ratesPct: { start: pct(k.startRate), session1: pct(k.session1Completion), completionOfSignups: pct(k.completionRate), workingProjectLink: pct(k.workingLinkRate) }, nextActions: actions(scopes.all) },
      internshipCampaign: scopes.camp ? { since: CAMPAIGN_START, funnel: funnel(scopes.camp), nextActions: actions(scopes.camp) } : null,
      last7Days: trend ? { signups: lastDays(trend, "join", day, 7), starters: lastDays(trend, "start", day, 7), completers: lastDays(trend, "complete", day, 7) } : null,
      weekToDate: trend ? weekToDate(trend, day) : null,
      campaignLinks: (linkScopes ?? []).map((l) => {
        const c = links.state === "ok" ? links.list.find((x) => x.code === l.code) : undefined;
        return { code: l.code, label: l.label, programs: c?.programs.map((p) => p.name), link: c?.totals, funnel: funnel(l.scope), nextActions: actions(l.scope) };
      }),
      latestAiSummary: advice?.advice.summary.en ?? null,
    };
  }
  if (links.state === "ok") out.allCampaignLinks = links.list.map((c) => ({ code: c.code, label: c.label, active: c.active, programs: c.programs.map((p) => p.name), ...c.totals }));
  if (tasks) out.teamTasks = tasks.filter((x) => x.status === "open").map((x) => ({ title: x.title, detail: x.detail.slice(0, 300) || undefined, pic: x.pic.split("@")[0], mine: asker !== null && x.pic === asker ? true : undefined, from: x.scope ? `${x.scope}:${x.issueId ?? ""}` : null, since: x.createdAt.toISOString().slice(0, 10) }));
  if (rows) out.sales = salesForAi(rows, asker);
  if (missing.length) out.notAvailableNow = missing;
  out.owners = { dinda: "Marketing", kusuma: "Education & Content", sandy: "Operations & Partnerships" };
  return out;
}
