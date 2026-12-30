// The account: one lead's full story (members only). The stage, four numbers,
// the details from the lead form, and the activity: next step on top, newest
// update first, nothing overwritten. Editing the fields is /sales/[id]/edit.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Person, Reach } from "@/components/Hero";
import { UpdateButton } from "@/components/UpdatePanel";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { hiddenTabs, krwRate, salesWeekends } from "@/lib/settings";
import { fmtWon } from "@/lib/format";
import { krwOf, leadSales } from "@/lib/sales/global";
import { idrOf } from "@/lib/sales/rupiah";
import { rupiahRate } from "@/lib/sales/rupiah-rate";
import { RateLine, Rp } from "../HomeParts";
import { DROP_REASONS, leadTypeOf, tempOf } from "@/lib/sales/lead";
import { dueGroup } from "@/lib/sales/board";
import { TRACK_TAB, companyKey, trackHref, tracksOf } from "@/lib/sales/track";
import { getDeal, trackLeads } from "@/lib/sales/store";
import { todayJakarta } from "@/lib/sales/week";
import { MoveTrack } from "../MoveTrack";
import { moveStage } from "../actions";
import { UpdateScope } from "../UpdateScope";
import { choiceName, pipelineNames, statusName } from "../shared";

export const dynamic = "force-dynamic";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const STAGES = ["contacted", "meeting", "proposal", "won"] as const;

export default async function Account({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ask?: string; err?: string }> }) {
  const user = await requireRole("edit");
  const lang = await getLang();
  const t = translator(lang);
  if (!hasDashboardDb()) notFound();
  const { id } = await params;
  const { ask, err } = await searchParams;
  const [leads, hidden, found, { rate }, { on: weekends }, fx] = await Promise.all([trackLeads(), hiddenTabs(), getDeal(id), krwRate(), salesWeekends(), rupiahRate()]);
  if (!found) notFound();
  const { deal: d, row, events, updates } = found;
  const track = tracksOf(leads).get(id) ?? "non_sales", sales = track === "sales";
  if (hidden.includes(TRACK_TAB[track])) notFound();   // menu hidden in /admin
  const others = leads.filter((l) => companyKey(l.org) === companyKey(d.org)).length - 1;   // they move with this one
  const g = d.global, today = todayJakarta();

  const day = (s: string, year = false) => new Date(s + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", day: "numeric", month: "short", ...((year || s.slice(0, 4) !== today.slice(0, 4)) && { year: "numeric" }) });
  const when = (at: Date) => at.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const rp = (n: number) => new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
  const edit = (hash = "") => `/sales/${d.id}/edit${hash}`;
  const add = (label: Key, hash: string) => <Link className="sx-add" href={edit(hash)}>{t(label)}</Link>;

  const krw = krwOf({ ...g, krwRate: row.krwRate }, rate), potential = leadSales(krw, g.winRate);
  const inRp = { krw, local: g.budgetLocal }, typed = g.budgetLocal !== null;   // rupiah next to the won
  const temp = tempOf({ statusId: d.statusId, winRate: g.winRate });
  const at = STAGES.indexOf(d.statusId as (typeof STAGES)[number]);
  const off = ["lose", "drop", "nurture"].includes(d.statusId);
  const next = d.fields.nextSteps ?? "", due = dueGroup(g.followUpOn, today);

  const size = [d.fields.participants, g.duration].filter(Boolean).join(", ");
  const details: [Key, React.ReactNode][] = [
    ["sales.a.contact", (d.contact.name || d.contact.email || d.contact.wa) && <span className="sx-person">
      {d.contact.name && <b>{d.contact.name}</b>}{[d.contact.role, g.contactDept].filter(Boolean).join(", ")}<Reach wa={d.contact.wa} email={d.contact.email} mail={t("sales.c.mail")} /></span>],
    ["sales.f.pic", d.pic && <Person name={d.pic.name} none="" />],
    ["sales.f.projectName", g.projectName],
    ["sales.f.program", choiceName(t, "program", g.program)],
    ["sales.f.industry", choiceName(t, "industry", g.industry)],
    ["sales.f.leadType", choiceName(t, "leadType", sales ? leadTypeOf({ leadType: g.leadType, pipeline: d.pipeline }) : g.leadType)],
    ["sales.f.purpose", g.purpose || d.fields.description],
    ["sales.f.audience", g.audience],
    ["sales.a.size", size],
    ["sales.f.scope", g.scope || d.fields.product],
    ["sales.a.source", [g.referralSource, g.leadChannel].filter(Boolean).join(", ")],
    ["sales.a.payment", [g.payment, g.paymentProof].filter(Boolean).join(", ")],
    ["sales.f.links", d.links.length > 0 && <span className="sx-person">{d.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.text}</a>)}</span>],
    ["sales.f.pipeline", pipelineNames(t)[d.pipeline]],
  ];
  const missing = details.filter(([, v]) => !v).map(([k]) => t(k));

  return (
    <>
      <Header lang={lang} user={user} at={trackHref(track)} />
      <main className="db-main fresh sx">
        <div className="db-inner"><UpdateScope editor today={today} weekends={weekends} t={t} lang={lang}>
          <Link className="sx-back" href={`${trackHref(track)}?view=pool${d.pipeline === "clients" ? "" : `&p=${d.pipeline}`}`}>‹ {t("sales.a.toList")}</Link>
          <header className="sx-head">
            <div className="sx-name">
              <h1>{d.org}</h1>
              {sales && temp && <span className={`sx-tag is-${temp}`}>{t(`sales.temp.${temp}` as Key)}</span>}
              {g.pillar && <span className="sx-tag is-pillar">{choiceName(t, "pillar", g.pillar)}</span>}
              {d.archived && <span className="sx-tag is-cool">{t("sales.archived")}</span>}
            </div>
            <div className="sx-acts">
              {g.slackLink && <a className="btn btn-inline sx-ghost" href={g.slackLink} target="_blank" rel="noopener noreferrer">{t("sales.a.slack")}</a>}
              <MoveTrack id={d.id} from={track} t={t} />
              <Link className="btn btn-inline sx-ghost" href={edit()}>{t("sales.a.edit")}</Link>
              {!d.archived && <UpdateButton className="btn btn-inline" label={t("sales.u.title")} lead={{ id: d.id, org: d.org, nextStep: next, followUpOn: g.followUpOn, winRate: g.winRate }} />}
            </div>
          </header>

          {others > 0 && <p className="sx-with">{t("sales.move.with", { n: String(others) })}</p>}

          <div className="sx-stage-row">
            <form action={moveStage} className={off ? "sx-stages is-off" : "sx-stages"} aria-label={t("sales.a.stage")}>
              <input type="hidden" name="id" value={d.id} />
              {STAGES.map((s, i) => (
                <button key={s} name="statusId" value={s} disabled={i === at || d.archived} aria-current={i === at ? "step" : undefined}
                  className={i < at ? "is-done" : i === at ? "is-now" : undefined}>{t(`sales.stage.${s}` as Key)}</button>
              ))}
            </form>
            {!d.archived && <details className="sx-more" open={ask === "drop" || undefined}>
              <summary>{t("sales.a.more")}</summary>
              <div>
                <form action={moveStage}><input type="hidden" name="id" value={d.id} />
                  <button name="statusId" value="nurture" disabled={d.statusId === "nurture"}>{t("sales.stage.nurture")}</button>
                  <button name="statusId" value="lose" disabled={d.statusId === "lose"}>{t("sales.stage.lose")}</button></form>
                <form action={moveStage} className="sx-drop"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="statusId" value="drop" />
                  <fieldset><legend>{t("sales.a.why")}</legend>
                    {err === "reason" && <p className="alert" role="alert">{t("sales.a.whyErr")}</p>}
                    {DROP_REASONS.map((r) => <label key={r}><input type="radio" name="reason" value={r} required defaultChecked={g.dropReason === r} /> {choiceName(t, "dropReason", r)}</label>)}
                  </fieldset>
                  <button className="btn btn-inline">{t("sales.a.drop")}</button></form>
              </div>
            </details>}
          </div>
          {off && <p className="sx-calm">{statusName(t, d.statusId)}{g.dropReason && `: ${choiceName(t, "dropReason", g.dropReason)}`}{g.endOn && `, ${day(g.endOn, true)}`}. {t("sales.a.reopen")}</p>}
          {d.statusId === "prospect" && <p className="sx-calm">{t("sales.a.prospect")}</p>}

          {sales ? <section className="sx-band"><dl className="sx-nums">
            <div><dt>{t("sales.a.value")}</dt><dd>{krw !== null ? <>{fmtWon(krw)}{!typed && <Rp n={idrOf(inRp, fx.rate)} lang={lang} />}</> : g.budgetLocal !== null ? rp(g.budgetLocal) : add("sales.a.addBudget", "#money")}</dd>
              {krw !== null && g.budgetLocal !== null ? <small>{rp(g.budgetLocal)}</small> : krw === null && g.budgetRange && <small>{choiceName(t, "budgetRange", g.budgetRange)}</small>}</div>
            <div><dt>{t("sales.u.win")}</dt><dd>{g.winRate !== null ? `${g.winRate}%` : add("sales.a.addWin", "#money")}</dd></div>
            <div className="is-key"><dt>{t("sales.a.potential")}</dt><dd>{potential !== null ? <>{fmtWon(potential)}<Rp n={leadSales(idrOf(inRp, fx.rate), g.winRate)} typed={typed} lang={lang} /></> : "–"}</dd><small>{t("sales.a.potentialHint")}</small></div>
            <div><dt>{t("sales.f.closeOn")}</dt><dd>{g.closeOn ? day(g.closeOn, true) : add("sales.a.addClose", "#money")}</dd></div>
          </dl>
            {krw !== null && <div className="hz-bar is-big" role="img" aria-label={t("sales.h.key")}><i style={{ width: `${g.winRate ?? 0}%` }} /></div>}
            {krw !== null && !typed && <p className="sx-rate"><RateLine fx={fx} t={t} lang={lang} /></p>}
          </section> : <section className="sx-band"><dl className="sx-nums is-three">
            <div className="is-key"><dt>{t("sales.ns.when")}</dt><dd>{g.followUpOn ? day(g.followUpOn) : t("sales.ns.empty")}</dd>{due === "overdue" && <small>{t("sales.fu.g.overdue")}</small>}</div>
            <div><dt>{t("sales.f.pic")}</dt><dd>{d.pic?.name || t("sales.ns.empty")}</dd></div>
            <div><dt>{t("sales.ns.lastNews")}</dt><dd>{updates[0] ? day(updates[0].onDay) : "–"}</dd>{!updates[0] && <small>{t("sales.fu.noLast")}</small>}</div>
          </dl></section>}

          <div className="sx-two">
            <section className="sx-card">
              <h2>{t("sales.a.details")}</h2>
              <dl className="sx-facts">{details.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl>
              {missing.length > 0 && <p className="sx-missing">{t("sales.a.missing", { list: missing.join(", ") })} <Link href={edit()}>{t("sales.a.fill")}</Link></p>}
            </section>
            <section className="sx-card">
              <h2>{t("sales.a.activity")}</h2>
              <p className="sx-next">
                <b>{t("sales.u.next")}{g.followUpOn && `, ${day(g.followUpOn)}`}:</b> {next || t("sales.a.noNext")}
                {due === "overdue" && <span className="sx-tag is-overdue">{t("sales.fu.g.overdue")}</span>}{due === "today" && <span className="sx-tag is-today">{t("sales.fu.g.today")}</span>}
              </p>
              {updates.length === 0 ? <p className="sx-none">{t("sales.a.noUpdates")}</p> : (
                <ol className="sx-log">{updates.map((u) => (
                  <li key={u.id}><b>{day(u.onDay)}</b><span>{t(`sales.u.ch.${u.channel || "none"}` as Key)}</span><div><p>{u.text}</p><small>{u.by}</small></div></li>
                ))}</ol>
              )}
              <details className="sx-hist"><summary>{t("sales.a.changes")}</summary>
                <ul className="history">{events.map((e) => (
                  <li key={e.id}><span className="muted">{when(e.at)}, {e.by}</span>{" "}
                    {e.kind === "track" ? t(`sales.ev.track.${e.toStatus}` as Key)
                      : e.kind === "status" ? t("sales.ev.status", { from: statusName(t, e.fromStatus ?? ""), to: statusName(t, e.toStatus ?? "") })
                      : e.kind === "global" || (e.kind === "imported" && (e.fromStatus || !e.toStatus))
                        ? <>{t(e.kind === "global" ? "sales.ev.global" : "sales.ev.sheet")}{e.fromStatus && e.toStatus && <>, {t("sales.ev.status", { from: statusName(t, e.fromStatus), to: statusName(t, e.toStatus) })}</>}</>
                        : t(`sales.ev.${e.kind}` as Key, { status: statusName(t, e.toStatus ?? "") })}
                    {e.fields.length > 0 && <>: {e.fields.map((f) => t(`sales.f.${f}` as Key)).join(", ")}</>}</li>
                ))}</ul>
              </details>
            </section>
          </div>
        </UpdateScope></div>
      </main>
    </>
  );
}
