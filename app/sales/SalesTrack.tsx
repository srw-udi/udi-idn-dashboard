// The Sales and Non-Sales menus, one page for both (lib/sales/track.ts says which
// account is where): deals in the dashboard database (moved in once from the
// "IDN-Sales Status" sheet in /admin/sales). Everyone signed in sees the
// pipelines; editors and admins also see contacts, add deals, change status
// and edit (lib/access.ts). Deals are archived, not deleted, by editors.
//
// Search, filter and page live in the URL (lib/sales/list.ts): the database
// returns one page of rows, and the cards are counted there (GROUP BY).
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { SalesStatusSelect } from "@/components/SalesStatusSelect";
import { HBars, WeeklyBars } from "@/components/SalesCharts";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { can } from "@/lib/access";
import { fmtInt } from "@/lib/format";
import { PIPELINES, type Outcome, type Money } from "@/lib/sales/parse";
import { SORTS, listHref, parseListQuery, type ListKind, type ListQuery } from "@/lib/sales/list";
import { DEADLINES, deadlineOf, type Deadline } from "@/lib/sales/deadline";
import { daysBetween } from "@/lib/sales/board";
import { getDeal, globalReport, onTrack, lastApplied, outreachContacted, pipelineStats, boardLeads, countMissing, lastSnapshot, planList, repliedOutreach, searchDeals, type SalesDealView } from "@/lib/sales/store";
import { loadHq, type HqLoad } from "@/lib/sales/hq";
import { hqChecks, hqMetrics, missingFromHq, periodOf } from "@/lib/sales/standard";
import { HqView, type HqData } from "./HqView";
import { rpRate, type RpRate } from "@/lib/sales/rupiah";
import { rupiahRate } from "@/lib/sales/rupiah-rate";
import { krwRate, salesCards, salesLeader, salesTabs, salesTargets, salesUploadEvery, salesWeekends } from "@/lib/settings";
import { freshness } from "@/lib/sales/freshness";
import type { SalesCard } from "@/lib/sales/prefs";
import { canSeeTab, homeOf, tabLabel, tabOf, tabQuery, navTabs, type SalesTab } from "@/lib/sales/tabs";
import { GlobalView } from "./GlobalView";
import { PlanView } from "./PlanView";
import { HomeView } from "./HomeView";
import { FollowHome } from "./FollowHome";
import { MoveTrack } from "./MoveTrack";
import { TRACK_TAB, otherTrack, trackHref, type Track } from "@/lib/sales/track";
import { FollowupsView } from "./FollowupsView";
import { UpdateScope } from "./UpdateScope";
import type { BoardLead } from "@/lib/sales/board";
import { ContactsView } from "./ContactsView";
import { contactList } from "@/lib/sales/contact-store";
import { picMembers } from "./shared";
import { todayJakarta } from "@/lib/sales/week";
import { STATUSES, completenessTotal } from "@/lib/sales/deals";
import { Cols, Hero, Person, Reach } from "@/components/Hero";
import { Pager } from "./Pager";
import { pipelineNames, statusName, statusOptions } from "./shared";

type T = ReturnType<typeof translator>;
type Stats = Awaited<ReturnType<typeof pipelineStats>>;
type List = Awaited<ReturnType<typeof searchDeals>>;

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };
const PATH: string[] = ["prospect", "contacted", "meeting", "proposal", "won"];   // the way a lead moves; always shown
/** What each list adds to the account, its status, the deadline and the PIC. Non-Sales has no amounts. */
const FOLLOW_COLS: Record<ListKind, string[]> = {
  all: ["kind", "nextSteps"],
  clients: ["nextSteps", "segment"],
  partners: ["nextSteps", "mou"],
  rfps: ["nextSteps", "timeline"],
};
const COLUMNS: Record<ListKind, string[]> = {
  all: ["kind", "nextSteps"],
  clients: ["segment", "leadsOn", "nextSteps", "proposal"],
  partners: ["segment", "mou", "nextSteps", "proposal"],
  rfps: ["segment", "grant", "timeline", "nextSteps", "proposal"],
};
const TOP = 10;   // rows shown in the segment and PIC counts
const CLEAR = { q: "", status: "", kind: "", due: "", miss: false, deadline: "", page: 1, archived: false } as const;   // another list starts without the filters of this one
const TAB_KEY: Record<SalesTab, Key> = {
  home: "sales.view.home", followups: "sales.view.followups", accounts: "sales.view.accounts", contacts: "sales.view.contacts", global: "sales.view.global",
};

export type ListParams = Promise<Record<string, string | string[] | undefined>>;

export async function SalesTrack({ track, searchParams }: { track: Track; searchParams: ListParams }) {
  const sales = track === "sales", base = trackHref(track);
  const sp = await searchParams;
  const user = await requireRole("view");
  if ((await hiddenTabs()).includes(TRACK_TAB[track])) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  const editor = can(user.role, "edit");
  const [on, { tabs: allTabs }, cards, { targets }, every, { on: weekends }] = await Promise.all([
    hasDashboardDb() ? onTrack(track).catch((e) => { console.error("sales: tracks failed", e); return null; }) : null, salesTabs(), salesCards(), salesTargets(), salesUploadEvery(), salesWeekends()]);
  // HQ's Global report covers every lead, so it is on Sales only
  const tabs = sales ? allTabs : { ...allTabs, order: allTabs.order.filter((x) => x !== "global") };
  // /sales with no view opens the first tab this person may see (members order
  // them in /sales/settings and choose which ones HQ's viewers see)
  // on a phone that is Follow-ups: who to call matters more there than the figures
  const phone = /Mobile|Android|iPhone/i.test((await headers()).get("user-agent") ?? "");
  const home = phone && canSeeTab(tabs, "followups", editor) ? "followups" : homeOf(tabs, editor);
  const asked = parseListQuery(sp);
  const parsed = typeof sp.view === "string" && (sales || asked.view !== "global") && canSeeTab(tabs, tabOf(asked), editor) ? asked : { ...asked, ...(home ? tabQuery(home) : {}) };
  // Members may keep the follow-up dates from HQ's viewers (Follow-ups members-only); Non-Sales shows them to everyone
  const dates = !sales || canSeeTab(tabs, "followups", editor);
  const mayList: ListQuery = dates ? parsed : { ...parsed, deadline: "", sort: parsed.sort === "deadline" ? "complete" : parsed.sort };
  const q: ListQuery = editor ? mayList : { ...mayList, archived: false, miss: false };
  if (q.view === "plan" && !editor) notFound();   // setting dates and owners is for members
  if (!home) return <NoTabs lang={lang} user={user} at={base} t={t} />;   // every tab is members-only
  const canMine = editor;   // PICs are members, so only they have "my leads"
  const mine = canMine && q.mine ? user.email : null;

  let stats: Stats | null = null;
  let list: List = { deals: [], total: 0, due: { "": 0, overdue: 0, today: 0, next7: 0, none: 0 } };
  let failed = hasDashboardDb() && !on;
  let missing = 0;   // active leads without a budget or a win rate
  let source: Awaited<ReturnType<typeof lastApplied>> = null;
  let global: { fx: RpRate; report: Awaited<ReturnType<typeof globalReport>>; rate: Awaited<ReturnType<typeof krwRate>> } | null = null;
  let hq: { data: HqData; rate: Awaited<ReturnType<typeof krwRate>> } | null = null;
  let hqState: Exclude<HqLoad, { state: "ok" }> | null = null;
  let figures: { leads: BoardLead[]; fx: RpRate; before: Awaited<ReturnType<typeof lastSnapshot>>; members: Awaited<ReturnType<typeof picMembers>> } | null = null;
  let board: { leads: BoardLead[]; mine: boolean } | null = null;
  let plan: { list: Awaited<ReturnType<typeof planList>>; members: Awaited<ReturnType<typeof picMembers>> } | null = null;
  let contacts: { list: Awaited<ReturnType<typeof contactList>>; members: Awaited<ReturnType<typeof picMembers>> } | null = null;
  const today = todayJakarta();   // YYYY-MM-DD
  if (on) {
    try {
      source = await lastApplied();   // the latest upload, shown on every tab
      if (editor && (q.view === "pool" || q.view === "global")) missing = await countMissing(on);
      if (q.view === "home") {
        const [s0, leads, fx, before, members] = await Promise.all([pipelineStats(q.pipeline, on), krwRate().then((r) => boardLeads(r.rate, on)), sales ? rupiahRate() : rpRate(null, null), lastSnapshot(today), editor && !sales ? picMembers() : []]);
        stats = s0;
        figures = { leads, fx, before, members };
      } else if (q.view === "followups") {
        const [s0, leads, leader] = await Promise.all([pipelineStats(q.pipeline, on), krwRate().then((r) => boardLeads(r.rate, on)), salesLeader()]);
        stats = s0;
        // the team lead opens on everyone's follow-ups, a sales owner on their own
        const own = editor && user.email !== leader.email && leads.some((l) => l.picEmail === user.email && l.followUpOn);
        board = { leads, mine: editor && (sp.mine === undefined ? own : q.mine) };
      } else if (q.view === "plan") {
        const [s0, list0, members] = await Promise.all([pipelineStats(q.pipeline, on), planList(q, mine, editor, on), picMembers()]);
        stats = s0;
        plan = { list: list0, members };
      } else if (q.view === "contacts" && editor) {   // canSeeTab already keeps viewers out
        const [s0, list0, members] = await Promise.all([pipelineStats(q.pipeline, on), contactList(q, today, mine, track), picMembers()]);
        stats = s0;
        contacts = { list: list0, members };
      } else if (q.view === "global") {
        const [rate, load, fx] = await Promise.all([krwRate(), loadHq(), rupiahRate()]);
        if (load.state === "ok") {
          // Standard v0.4: HQ's country tab is the source; the outreach list gives Contacted
          const period = periodOf(q.period, today, targets.year);
          const [s0, contacted, replied] = await Promise.all([pipelineStats(q.pipeline, on), outreachContacted(period), repliedOutreach()]);
          stats = s0;
          hq = { rate, data: {
            ...load,
            metrics: hqMetrics(load.rows, contacted.inPeriod, period, rate.rate),
            checks: hqChecks(load.rows, today),
            missing: missingFromHq(replied, load.rows),
            contactedTotal: contacted.total,
          } };
        } else {
          hqState = load;
          const [s0, report] = await Promise.all([pipelineStats(q.pipeline, on), globalReport(q, editor, rate.rate, today)]);
          stats = s0;
          global = { report, rate, fx };
        }
      } else {
        [stats, list] = await Promise.all([pipelineStats(q.pipeline, on), searchDeals(q, editor, on, today)]);
      }
    } catch (e) {
      console.error("sales: load failed", e);
      failed = true;
    }
  }
  const nothingYet = !!stats && !on?.any;
  // moved from here to the other menu a moment ago: say so, with a way back
  const moved = editor && typeof sp.moved === "string" && /^[\w-]{1,40}$/.test(sp.moved) ? await getDeal(sp.moved).catch(() => null) : null;
  const admin = can(user.role, "admin");
  const title = tabLabel(tabs, tabOf(q), lang) ?? t(TAB_KEY[tabOf(q)]);
  // The sheet is uploaded by hand: when it was last, and whether that is within the cadence. Not on HQ's live sheet.
  const asOf = nothingYet ? null : <DataAsOf source={source} every={every.days} t={t} lang={lang} />;
  const stale = admin ? Object.keys(tabs.stale).length : 0;
  const note = (sp.imported || moved || stale > 0 || nothingYet) && <>
    {sp.imported && <p className="ok" role="status">{t("sales.imported")}</p>}
    {moved && <div className="sx-moved" role="status"><p>{t(`sales.moved.${otherTrack(track)}` as Key, { org: moved.deal.org })} <Link href={`/sales/${moved.deal.id}`}>{t("sales.moved.open")}</Link></p>
      <MoveTrack id={moved.deal.id} from={otherTrack(track)} back={base + listHref(q, {})} label={t("sales.moved.undo")} t={t} className="sx-link" /></div>}
    {stale > 0 && <p className="card-note"><Link href="/sales/settings">{t("sales.tabs.flag", { n: stale })}</Link></p>}
    {nothingYet && <p className="card-note">{t(admin ? "sales.emptyAdmin" : "sales.empty0")}{admin && <> <Link href="/admin/sales">{t("sales.importLink")}</Link></>}</p>}
  </>;

  const both = <>{note}<p className="card-note">{t("sales.g.bothTracks")}</p></>;   // its counts differ from the Sales pages

  return (
    <>
      <Header lang={lang} user={user} at={base} />
      <main className="db-main fresh sx">
        <div className="db-inner"><UpdateScope editor={editor} today={today} weekends={weekends} t={t} lang={lang}>
          {!hasDashboardDb() ? <p className="card-sub">{t("sales.noDb")}</p>
            : failed || !stats ? <p className="alert" role="alert">{t("sales.loadError")}</p>
            : <>
                <div className="sx-top"><nav className="subtabs" aria-label={t("sales.views")}>
                  {navTabs(tabs, editor).map((tab) => {
                    const to = tabQuery(tab);
                    // the plan belongs to Follow-ups, and the Global report to Accounts when it has no tab of its own
                    const here = q.view === to.view || (q.view === "plan" && to.view === "followups") || (q.view === "global" && tab === "accounts" && !navTabs(tabs, editor).includes("global"));
                    const label = tabLabel(tabs, tab, lang) ?? t(TAB_KEY[tab]);
                    return (
                      <a key={tab} href={listHref(q, { ...CLEAR, ...to })} aria-current={here ? "page" : undefined}>
                        {label}
                      </a>
                    );
                  })}
                  </nav>
                  {editor && <span className="sx-tools">
                    <Link href="/sales/settings" title={t("sales.set.title")}>{t("sales.set.link")}</Link>
                    <Link className="sx-new" href={`/sales/new?track=${track}${q.view === "pool" && !q.miss && q.pipeline !== "all" ? `&p=${q.pipeline}` : ""}`}>{t("sales.newLead")}</Link>
                  </span>}
                </div>
                {(q.view === "pool" || q.view === "global") && canSeeTab(tabs, "accounts", editor) && (
                  <nav className="sx-filters sx-lists" aria-label={t("sales.acc.lists")}>
                    {(["all", ...PIPELINES] as const).map((p) => (
                      <Link key={p} href={listHref(q, { ...CLEAR, view: "pool", pipeline: p })} aria-current={q.view === "pool" && !q.miss && q.pipeline === p ? "page" : undefined}>
                        {listName(t, p)} {fmtInt(stats.perPipeline[p] ?? 0)}</Link>
                    ))}
                    {editor && <Link href={listHref(q, { ...CLEAR, view: "pool", miss: true })} aria-current={q.miss ? "page" : undefined}>{t(sales ? "sales.acc.need" : "sales.ns.need")} {fmtInt(missing)}</Link>}
                    {sales && canSeeTab(tabs, "global", editor) && <Link href={listHref(q, { ...CLEAR, view: "global" })} aria-current={q.view === "global" ? "page" : undefined}>{tabLabel(tabs, "global", lang) ?? t("sales.view.global")}</Link>}
                  </nav>
                )}
                {figures && !sales ? <FollowHome leads={figures.leads} members={figures.members} today={today} editor={editor} canFollow={canSeeTab(tabs, "followups", editor)} note={note} t={t} lang={lang} />
                : figures ? <HomeView leads={figures.leads} fx={figures.fx} before={figures.before} today={today} editor={editor} canFollow={canSeeTab(tabs, "followups", editor)} note={note} t={t} lang={lang} />
                : board ? <FollowupsView empty={sales ? undefined : t("sales.ns.empty")} leads={board.leads} mine={board.mine} quiet={editor && sp.quiet === "1"} me={user.email} today={today} editor={editor} note={note} t={t} lang={lang} />
                : contacts ? <ContactsView base={base} weekends={weekends} title={title} note={note} q={q} list={contacts.list} members={contacts.members} today={today} t={t} lang={lang} notice={{
                    taken: typeof sp.taken === "string" && /^\d+$/.test(sp.taken) ? Number(sp.taken) : undefined,
                    saved: typeof sp.saved === "string" && /^(none|\d{4}-\d{2}-\d{2})$/.test(sp.saved) ? sp.saved : undefined,
                    err: typeof sp.err === "string" ? sp.err : undefined }} />
                : plan ? <PlanView base={base} title={t("sales.view.plan")} sub={asOf} note={note} q={q} plan={plan.list} members={plan.members} today={today} err={typeof sp.err === "string" ? sp.err : undefined} t={t} lang={lang} />
                : hq ? <HqView title={title} note={both} q={q} hq={hq.data} rate={hq.rate} editor={editor} today={today} hidden={cards} targets={targets}
                    msg={{ ok: typeof sp.ok === "string" ? sp.ok : undefined, err: typeof sp.err === "string" ? sp.err : undefined }} t={t} lang={lang} />
                : global ? <GlobalView title={title} sub={asOf} note={<>{both}{hqState && <HqNote s={hqState} admin={can(user.role, "admin")} t={t} />}</>} q={q} report={global.report} rate={global.rate} fx={global.fx} editor={editor} today={today} hidden={cards} targets={targets}
                    msg={{ ok: typeof sp.ok === "string" ? sp.ok : undefined, err: typeof sp.err === "string" ? sp.err : undefined }} t={t} lang={lang} /> : <>
                {q.miss ? <Hero title={t(sales ? "sales.acc.need" : "sales.ns.need")} sub={<p className="card-sub">{t(sales ? (missing > 0 ? "sales.acc.needSub" : "sales.acc.needNone") : missing > 0 ? "sales.ns.needSub" : "sales.ns.needNone")}</p>} note={note} />
                  : <PipelineHero money={sales} q={q} stats={stats} hidden={cards} editor={editor} title={listName(t, q.pipeline)} sub={asOf} note={note} t={t} lang={lang} />}
                <DealsCard track={track} q={q} list={list} dates={dates} today={today} editor={editor} t={t} lang={lang} />
                {!q.miss && <Breakdown q={q} stats={stats} hidden={cards} t={t} />}
                </>}
              </>}
        </UpdateScope></div>
      </main>
    </>
  );
}

/** "Latest upload: 14 Dec 2026, 10:00 WIB (file.xlsx) · 1 day ago · within the 7-day update cycle". Information, not a warning. */
function DataAsOf({ source, every, t, lang }: { source: Awaited<ReturnType<typeof lastApplied>>; every: number; t: T; lang: Lang }) {
  const f = freshness(source?.appliedAt ?? null, new Date(), every);
  if (!source?.appliedAt || !f) return <p className="card-sub">{t("sales.sourceDbNoImport")}</p>;
  const age = f.ageDays === 0 ? t("sales.fresh.today") : f.ageDays === 1 ? t("sales.fresh.yesterday") : t("sales.fresh.daysAgo", { n: f.ageDays });
  const state = f.behindDays === 0 ? t("sales.fresh.within", { every })
    : t(f.behindDays === 1 ? "sales.fresh.behind1" : "sales.fresh.behind", { n: f.behindDays, every });
  return (
    <p className="card-sub">
      {t("sales.fresh.line", { time: fmtTime(source.appliedAt, lang), file: source.fileName })} · {age} · {state}
    </p>
  );
}

const fmtTime = (d: Date, lang: Lang) => d.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

function money(m: Pick<Money, "currency">, amount: number, lang: Lang) {
  return m.currency
    ? new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: m.currency, maximumFractionDigits: 0 }).format(amount)
    : fmtInt(amount);
}

/** The pipeline at a glance: the totals, then a column per stage. The five stages always show; lost, dropped and nurture only when there are any. */
function PipelineHero({ money: amounts, q, stats, hidden, editor, title, sub, note, t, lang }: {
  money: boolean; q: ListQuery; stats: Stats; hidden: SalesCard[]; editor: boolean; title: string; sub: React.ReactNode; note: React.ReactNode; t: T; lang: Lang;
}) {
  const s = stats.summary;
  const on = (c: SalesCard) => !hidden.includes(c);   // members hide cards in /sales/settings
  const open = s.money.filter((m) => m.open).map((m) => money(m, m.open, lang)).join(" + ");
  const won = s.money.filter((m) => m.won).map((m) => money(m, m.won, lang)).join(" + ");
  const facts = [
    { label: t("sales.k.all"), value: fmtInt(s.totals.all) },
    { label: t("sales.k.open"), value: fmtInt(s.totals.open) },
    // Partners count signed MoUs (the MoU column), not won deals, and leave out 05_Drop
    stats.mouSigned !== null ? { label: t("sales.k.mouSigned"), value: fmtInt(stats.mouSigned) } : { label: t("sales.k.won"), value: fmtInt(s.totals.won) },
    ...(q.pipeline === "partners" ? []
      : amounts && q.pipeline === "rfps" && s.money.length > 0 ? [{ label: t("sales.k.money"), value: open || "–" }, ...(won ? [{ label: `${t("sales.k.money.won")}`, value: won }] : [])]
      : [{ label: t("sales.k.dropped"), value: fmtInt(s.totals.dropped) }]),
  ];
  const n = (id: string) => s.statuses.find((x) => x.key === id)?.count ?? 0;
  const stages = STATUSES.filter((x) => PATH.includes(x.id) || n(x.id) > 0);
  const max = Math.max(1, ...stages.map((x) => n(x.id)));
  return (
    <Hero title={title} sub={sub} note={note} facts={on("pool.kpis") ? facts : undefined} tools={editor && <>
      <Link className="chip-link" href={listHref(q, { archived: !q.archived, page: 1 })}>{t(q.archived ? "sales.hideArchived" : "sales.showArchived")}</Link>
    </>}>
      {on("pool.status") && <Cols kind="stages" label={t("sales.byStatus")} items={stages.map((x) => ({
        id: x.id, value: fmtInt(n(x.id)), label: statusName(t, x.id), fill: n(x.id) / max, tone: x.outcome === "won" ? "won" as const : undefined,
        href: listHref(q, { status: q.status === x.id ? "" : x.id, page: 1 }), on: q.status === x.id,
      }))} />}
    </Hero>
  );
}

function Breakdown({ q, stats, hidden, t }: { q: ListQuery; stats: Stats; hidden: SalesCard[]; t: T }) {
  const total = stats.summary.totals.all;
  const segment = !hidden.includes("pool.segment");
  const pics = segment && q.pipeline !== "rfps" && stats.pics.length > 0;
  const weekly = !hidden.includes("pool.weekly") && stats.weeks.some((w) => w.label);
  if (!segment && !weekly) return null;
  return (
    <section className="db-section db-grid">
      {segment && <article className={`db-card ${pics ? "col-6" : "col-12"}`}>
        <div className="card-head"><div><h2 className="card-title">{t("sales.bySegment")}</h2></div></div>
        <Counted rows={stats.segments} total={total} t={t} />
      </article>}
      {pics && <article className="db-card col-6">
        <div className="card-head"><div><h2 className="card-title">{t("sales.byPic")}</h2></div></div>
        <Counted rows={stats.pics} total={total} t={t} />
      </article>}
      {weekly && (
        <article className="db-card col-12">
          <div className="card-head"><div>
            <h2 className="card-title">{t("sales.weekly")}</h2>
            <p className="card-sub">{t("sales.weeklySub")}</p>
          </div></div>
          <WeeklyBars rows={stats.weeks} emptyLabel={t("sales.noWeek")} wonShare={(p) => t("sales.wonShare", { p })}
            legend={{ won: t("sales.k.won"), open: t("sales.k.open"), dropped: t("sales.k.dropped") }} />
        </article>
      )}
    </section>
  );
}

const listName = (t: T, p: ListKind) => (p === "all" ? t("sales.p.all") : pipelineNames(t)[p]);

function DealsCard({ track, q, list, dates, today, editor, t, lang }: { track: Track; q: ListQuery; list: List; dates: boolean; today: string; editor: boolean; t: T; lang: Lang }) {
  const cols = (track === "sales" ? COLUMNS : FOLLOW_COLS)[q.pipeline];
  const empty = track === "sales" ? "–" : t("sales.ns.empty");
  const back = trackHref(track) + listHref(q, {});
  const statuses = statusOptions(t);
  const from = list.total === 0 ? 0 : (q.page - 1) * q.per + 1;
  const to = Math.min(q.page * q.per, list.total);
  const filtered = !!(q.q || q.status || q.deadline);

  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("sales.deals")}</h2>
          <p className="card-sub">{t(editor ? "sales.dealsSubEditor" : "sales.dealsSubViewer")}</p>
        </div></div>

        <form className="sales-search" role="search" method="get">
          <input type="hidden" name="view" value="pool" />
          {q.miss && <input type="hidden" name="miss" value="1" />}
          {q.deadline && <input type="hidden" name="deadline" value={q.deadline} />}
          {q.pipeline !== "all" && <input type="hidden" name="p" value={q.pipeline} />}
          {q.archived && <input type="hidden" name="archived" value="1" />}
          <label className="field sales-q">
            <span className="filter-label">{t("sales.search.label")}</span>
            <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t(editor ? "sales.search.hintEditor" : "sales.search.hintViewer")} />
          </label>
          <label className="field">
            <span className="filter-label">{t("sales.col.status")}</span>
            <span className="select-wrap">
              <select name="status" defaultValue={q.status}>
                <option value="">{t("sales.search.allStatus")}</option>
                {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </span>
          </label>
          <label className="field">
            <span className="filter-label">{t("sales.search.sort")}</span>
            <span className="select-wrap">
              <select name="sort" defaultValue={q.sort}>
                {SORTS.filter((s) => dates || s !== "deadline").map((s) => <option key={s} value={s}>{t(`sales.sort.${s}` as Key)}</option>)}
              </select>
            </span>
          </label>
          <button className="btn btn-inline">{t("sales.search.go")}</button>
          {filtered && <Link className="chip-link" href={listHref(q, { q: "", status: "", deadline: "", page: 1 })}>{t("sales.search.reset")}</Link>}
        </form>

        {dates && <nav className="sx-filters sx-deadline" aria-label={t("sales.dl.filter")}>
          {DEADLINES.map((d) => (
            <Link key={d} href={listHref(q, { deadline: d, page: 1 })} scroll={false} aria-current={q.deadline === d ? "page" : undefined}>{t(DL_KEY[d])} {fmtInt(list.due[d])}</Link>
          ))}
        </nav>}

        <p className="card-sub sales-count" aria-live="polite">
          {list.total === 0
            ? t(filtered ? "sales.noResults" : "sales.dealsEmpty")
            : list.deals.length === 0
              ? <>{t("sales.pageEmpty", { total: fmtInt(list.total) })} <Link href={listHref(q, { page: 1 })}>{t("sales.firstPage")}</Link></>
              : t("sales.results", { from: fmtInt(from), to: fmtInt(to), total: fmtInt(list.total) })}
        </p>

        {list.deals.length > 0 && (
          <div className="table-wrap">
            <table className="db-table sales-table">
              <thead><tr>
                <th>{t("sales.col.org")}</th>
                <th>{t("sales.col.status")}</th>
                {dates && <th>{t("sales.col.followUp")}</th>}
                <th>{t("sales.col.pic")}</th>
                {editor && <th>{t("sales.col.contact")}</th>}
                {cols.map((c) => <th key={c} className={c === "grant" ? "num" : undefined}>{t(`sales.col.${c}` as Key)}</th>)}
              </tr></thead>
              <tbody>
                {list.deals.map((d) => (
                  <tr key={d.id} className={d.archived ? "is-archived" : undefined}>
                    <td className="sales-org" data-label={t("sales.col.org")}>
                      {editor ? <Link href={`/sales/${d.id}`}>{d.org}</Link> : d.org}
                      {editor && <span className="sales-fill" title={t("sales.fillTitle")}>{t("sales.fill", { n: d.completeness, total: completenessTotal(d.pipeline) })}</span>}
                      {d.archived && <span className="chip plain sales-arch">{t("sales.archived")}</span>}
                      {editor && <MoveTrack id={d.id} from={track} back={back} t={t} className="sx-link" />}
                    </td>
                    <td data-label={t("sales.col.status")}>
                      {editor && !d.archived
                        ? <SalesStatusSelect key={d.statusId} id={d.id} value={d.statusId} statuses={statuses} label={t("sales.col.status")} />
                        : <span className={CHIP[d.status.outcome]}>{statusName(t, d.statusId)}</span>}
                    </td>
                    {dates && <td data-label={t("sales.col.followUp")}><DeadlineCell d={d} today={today} t={t} lang={lang} /></td>}
                    <td data-label={t("sales.col.pic")}><Person name={d.pic?.name ?? ""} none={empty} /></td>
                    {editor && <td data-label={t("sales.col.contact")}><ContactCell d={d} mail={t("sales.c.mail")} /></td>}
                    {cols.map((c) => <td key={c} className={c === "nextSteps" ? "sales-long" : c === "grant" ? "num" : undefined} data-label={t(`sales.col.${c}` as Key)}>{c === "kind" ? listName(t, d.pipeline) : cell(d, c, lang, empty)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pager q={q} total={list.total} t={t} />
      </article>
    </section>
  );
}

const DL_KEY: Record<Deadline, Key> = { "": "sales.w.all", overdue: "sales.dl.overdue", today: "sales.dl.today", next7: "sales.dl.next7", none: "sales.dl.none" };

/** The date, and in words when it is overdue or today; a closed lead shows only its date. */
function DeadlineCell({ d, today, t, lang }: { d: SalesDealView; today: string; t: T; lang: Lang }) {
  const on = d.global.followUpOn, state = deadlineOf({ statusId: d.statusId, followUpOn: on }, today);
  if (!on) return <span className="muted">{t("sales.dl.none")}</span>;
  const late = daysBetween(on, today);
  return (
    <span className="sx-dl">
      <span>{new Date(on + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", dateStyle: "medium" })}</span>
      {state === "overdue" && <span className="chip st-bad">{t(late === 1 ? "sales.dl.late1" : "sales.dl.late", { n: fmtInt(late) })}</span>}
      {state === "today" && <span className="chip st-warn">{t("sales.dl.today")}</span>}
    </span>
  );
}

function cell(d: SalesDealView, c: string, lang: Lang, empty: string): React.ReactNode {
  if (c === "segment") return d.segment || "–";
  if (c === "nextSteps") return d.fields.nextSteps || empty;
  if (c === "grant") return d.money ? money(d.money, d.money.amount, lang) : d.fields.grant || "–";
  if (c === "proposal") return d.links.length
    ? d.links.map((l) => <a key={l.url} className="sales-link" href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}>{l.text}</a>)
    : "–";
  return d.fields[c as keyof typeof d.fields] || "–";
}

function Counted({ rows, total, t }: { rows: { label: string; count: number }[]; total: number; t: T }) {
  if (rows.length === 0) return <p className="card-sub">{t("sales.dealsEmpty")}</p>;
  const rest = rows.slice(TOP);
  return <HBars total={total} emptyLabel={t("sales.empty")} rows={rows.slice(0, TOP).map((r) => ({ ...r, tone: "series" as const }))}
    more={{ label: t("sales.more", { n: fmtInt(rest.length) }), count: rest.reduce((a, r) => a + r.count, 0) }} />;
}

/** Name and role, then WhatsApp and e-mail as buttons. */
function ContactCell({ d, mail }: { d: SalesDealView; mail: string }) {
  const { name, role, email, wa } = d.contact;
  if (!name && !role && !email && !wa) return <>–</>;
  return (
    <span className="sales-contact">
      {name && <span className="sales-contact-name">{name}</span>}
      {role && <span className="muted">{role}</span>}
      <Reach wa={wa} email={email} mail={mail} />
    </span>
  );
}

/** Why the Global report still reads the dashboard's copy: HQ's sheet is not connected, or could not be read. */
function HqNote({ s, admin, t }: { s: Exclude<HqLoad, { state: "ok" }>; admin: boolean; t: T }) {
  if (s.state === "unset") return admin ? <p className="card-note">{t("sales.hq.unset")}</p> : null;
  return (
    <p className="alert" role="alert">
      {t(`sales.hq.err.${s.reason}` as Key, { email: s.serviceEmail })}
    </p>
  );
}

/** HQ's viewers when members have made every Sales tab members-only. */
function NoTabs({ lang, user, at, t }: { lang: Lang; at: string; user: Parameters<typeof Header>[0]["user"]; t: T }) {
  return (
    <>
      <Header lang={lang} user={user} at={at} />
      <main className="db-main"><div className="db-inner"><p className="card-sub">{t("sales.aud.none")}</p></div></main>
    </>
  );
}
