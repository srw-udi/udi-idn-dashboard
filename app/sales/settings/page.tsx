// /sales/settings — what members set for everyone on the Sales tab: the order
// and names of its tabs (a name typed in one language waits for the others; an
// admin fills them with AI), which cards are hidden, HQ's targets, and how
// often the sheet is expected to be uploaded.
import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { hiddenTabs, salesCards, salesLeader, salesTabs, salesTargets, salesUploadEvery, salesWeekends } from "@/lib/settings";
import { SALES_CARDS } from "@/lib/sales/prefs";
import { fmtInt } from "@/lib/format";
import { TAB_LANGS, isAlwaysMembers, type SalesTab } from "@/lib/sales/tabs";
import { calendarConfig } from "@/lib/google/calendar";
import { picMembers } from "../shared";
import { canTranslate } from "@/lib/sales/translate";
import { moveSalesTab, renameSalesTab, resetSalesTabs, setSalesCard, setSalesLeader, setSalesTabAudience, setSalesTargets, setSalesUploadEvery, setSalesWeekends, translateSalesTabs } from "./actions";

export const dynamic = "force-dynamic";

const BUILT_IN: Record<SalesTab, Key> = {
  home: "sales.view.home", followups: "sales.view.followups", accounts: "sales.view.accounts", contacts: "sales.view.contacts", global: "sales.view.global",
};
const LANG_LABEL: Record<Lang, string> = { en: "EN", id: "ID", ko: "한국어" };
const TAB_ERRORS = ["save", "no_ai", "translate"];   // the targets and upload cards show their own error

export default async function SalesSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; bad?: string }> }) {
  const user = await requireRole("edit");
  const off = await hiddenTabs();
  if (off.includes("sales") && off.includes("non-sales")) notFound();   // the settings are for both menus
  const lang = await getLang();
  const t = translator(lang);
  const { ok, err, bad } = await searchParams;
  const admin = can(user.role, "admin");
  const [{ tabs, by, at }, hidden, tg, every, leader, members, weekends] = await Promise.all([salesTabs(), salesCards(), salesTargets(), salesUploadEvery(), salesLeader(), picMembers(), salesWeekends()]);
  const when = (d: Date) => d.toLocaleString(lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const badFields = (bad ?? "").split(",");
  const waiting = (Object.keys(tabs.stale) as SalesTab[]).filter((k) => tabs.stale[k]?.length);
  const ai = canTranslate();

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh sx">
        <div className="db-inner narrow-wide">
          <Hero title={t("sales.set.title")} sub={<p className="mast-lead">{t("sales.set.sub")}</p>} back={{ href: "/sales", label: t("sales.set.back") }} jump={[
            { href: "#tabs", label: t("sales.tabs.title") }, { href: "#cards", label: t("sales.cards.title") }, { href: "#targets", label: t("sales.tg.title") },
            { href: "#upload", label: t("sales.fresh.title") }, { href: "#days", label: t("sales.days.title") }, { href: "#leader", label: t("sales.lead.title") },
          ]} />

          <article className="db-card" id="tabs">
            <h2 className="card-title">{t("sales.tabs.title")}</h2>
            <p className="card-sub">{t("sales.tabs.sub", { lang: LANG_LABEL[lang] })}</p>
            {by && at && <p className="card-note">{t("sales.tabs.lastBy", { by, time: at.toLocaleString(lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) })}</p>}
            {!hasDashboardDb() && <p className="alert" role="alert">{t("sales.noDb")}</p>}
            {err && TAB_ERRORS.includes(err) && <p className="alert" role="alert">{t(`sales.tabs.err.${err}` as Key)}</p>}
            {ok === "translated" ? <p className="ok" role="status">{t("sales.tabs.translated")}</p> : ok && ok !== "targets" && <p className="ok" role="status">{t("admin.saved")}</p>}

            <table className="db-table tabs-table">
              <thead><tr><th>{t("sales.tabs.order")}</th><th>{t("sales.tabs.name", { lang: LANG_LABEL[lang] })}</th><th>{t("sales.tabs.others")}</th><th>{t("sales.aud.col")}</th></tr></thead>
              <tbody>
                {tabs.order.map((tab, i) => (
                  <tr key={tab}>
                    <td data-label={t("sales.tabs.order")}>
                      <span className="tabs-move">
                        <form action={moveSalesTab}><input type="hidden" name="tab" value={tab} /><input type="hidden" name="dir" value="up" />
                          <button className="btn btn-inline btn-quiet" disabled={i === 0} aria-label={t("sales.tabs.up")}>↑</button></form>
                        <form action={moveSalesTab}><input type="hidden" name="tab" value={tab} /><input type="hidden" name="dir" value="down" />
                          <button className="btn btn-inline btn-quiet" disabled={i === tabs.order.length - 1} aria-label={t("sales.tabs.down")}>↓</button></form>
                        <span className="muted">{i + 1}</span>
                      </span>
                    </td>
                    <td data-label={t("sales.tabs.name", { lang: LANG_LABEL[lang] })}>
                      <form action={renameSalesTab} className="plan-form">
                        <input type="hidden" name="tab" value={tab} /><input type="hidden" name="lang" value={lang} />
                        <input name="name" maxLength={40} defaultValue={tabs.stale[tab]?.includes(lang) ? "" : tabs.names[tab]?.[lang] ?? ""} placeholder={t(BUILT_IN[tab])} aria-label={t("sales.tabs.name", { lang: LANG_LABEL[lang] })} className="tabs-name" />
                        <button className="btn btn-inline btn-quiet">{t("sales.pl.save")}</button>
                      </form>
                    </td>
                    <td data-label={t("sales.tabs.others")}>
                      <span className="sales-contact">
                        {TAB_LANGS.filter((l) => l !== lang).map((l) => (
                          <span key={l}>
                            <span className="muted">{LANG_LABEL[l]}: </span>
                            {tabs.stale[tab]?.includes(l)
                              ? <span className="chip plain plan-tag is-warn">{t("sales.tabs.waiting")}</span>
                              : tabs.names[tab]?.[l] ?? <span className="muted">{translator(l)(BUILT_IN[tab])}</span>}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td data-label={t("sales.aud.col")}>
                      {isAlwaysMembers(tab) ? <span className="chip plain plan-tag is-warn">{t("sales.aud.always")}</span> : (() => { const only = tabs.membersOnly.includes(tab); return (
                        <form action={setSalesTabAudience} className="plan-form">
                          <input type="hidden" name="tab" value={tab} /><input type="hidden" name="only" value={only ? "0" : "1"} />
                          {only ? <span className="chip plain plan-tag is-warn">{t("sales.aud.members")}</span> : <span>{t("sales.aud.everyone")}</span>}
                          <button className="btn btn-inline btn-quiet">{t(only ? "sales.aud.open" : "sales.aud.close")}</button>
                        </form>
                      ); })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form action={resetSalesTabs} className="danger-zone">
              <button className="link-btn">{t("sales.tabs.reset")}</button>
            </form>
          </article>

          <article className="db-card" id="cards">
            <h2 className="card-title">{t("sales.cards.title")}</h2>
            <p className="card-sub">{t("sales.cards.sub")}</p>
            <table className="db-table">
              <thead><tr><th>{t("sales.cards.card")}</th><th>{t("tabs.state")}</th><th></th></tr></thead>
              <tbody>
                {SALES_CARDS.map((c) => {
                  const off = hidden.includes(c);
                  return (
                    <tr key={c}>
                      <td data-label={t("sales.cards.card")}>{t(`sales.cards.${c}` as Key)}</td>
                      <td data-label={t("tabs.state")}>{off ? <span className="chip plain plan-tag is-warn">{t("tabs.hidden")}</span> : t("tabs.shown")}</td>
                      <td className="num">
                        <form action={setSalesCard}>
                          <input type="hidden" name="card" value={c} />
                          <input type="hidden" name="hide" value={off ? "0" : "1"} />
                          <button className="btn btn-inline btn-quiet">{t(off ? "tabs.show" : "tabs.hide")}</button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </article>

          <article className="db-card" id="targets">
            <h2 className="card-title">{t("sales.tg.title")}</h2>
            <p className="card-sub">{t("sales.tg.sub")}</p>
            <p className="card-note">{tg.by && tg.at ? t("sales.tabs.lastBy", { by: tg.by, time: when(tg.at) }) : t("sales.tg.default")}</p>
            {ok === "targets" && <p className="ok" role="status">{t("admin.saved")}</p>}
            {err === "targets" && <p className="alert" role="alert">{t("sales.tg.err")}</p>}
            <form action={setSalesTargets} className="deal-form">
              <div className="deal-grid">
                {(["year", "contacted", "leads", "converted", "convertedKrw"] as const).map((k) => (
                  <label key={k} className={badFields.includes(k) ? "field is-bad" : "field"}>
                    <span className="filter-label">{t(`sales.tg.${k}` as Key)}</span>
                    <input name={k} inputMode="numeric" defaultValue={k === "convertedKrw" ? fmtInt(tg.targets[k]) : String(tg.targets[k])} required />
                    <span className="field-hint">{t(`sales.tg.${k}Hint` as Key)}</span>
                  </label>
                ))}
              </div>
              <div className="deal-actions"><button className="btn">{t("sales.tg.save")}</button></div>
            </form>
          </article>

          <article className="db-card" id="upload">
            <h2 className="card-title">{t("sales.fresh.title")}</h2>
            <p className="card-sub">{t("sales.fresh.sub")}</p>
            {every.by && every.at && <p className="card-note">{t("sales.tabs.lastBy", { by: every.by, time: when(every.at) })}</p>}
            {ok === "upload" && <p className="ok" role="status">{t("admin.saved")}</p>}
            {err === "upload" && <p className="alert" role="alert">{t("sales.fresh.err")}</p>}
            <form action={setSalesUploadEvery} className="member-form">
              <label className="field"><span className="filter-label">{t("sales.fresh.every")}</span>
                <input name="days" inputMode="numeric" defaultValue={every.days} /></label>
              <button className="btn" disabled={!hasDashboardDb()}>{t("admin.save")}</button>
            </form>
          </article>

          <article className="db-card" id="days">
            <h2 className="card-title">{t("sales.days.title")}</h2>
            <p className="card-sub">{t("sales.days.sub")}</p>
            {weekends.by && weekends.at && <p className="card-note">{t("sales.tabs.lastBy", { by: weekends.by, time: when(weekends.at) })}</p>}
            {ok === "days" && <p className="ok" role="status">{t("admin.saved")}</p>}
            <form action={setSalesWeekends} className="member-form">
              <label className="field"><span className="filter-label">{t("sales.days.which")}</span>
                <span className="select-wrap"><select name="weekends" defaultValue={weekends.on ? "1" : "0"}>
                  <option value="0">{t("sales.days.work")}</option>
                  <option value="1">{t("sales.days.all")}</option>
                </select></span></label>
              <button className="btn" disabled={!hasDashboardDb()}>{t("admin.save")}</button>
            </form>
          </article>

          <article className="db-card" id="leader">
            <h2 className="card-title">{t("sales.lead.title")}</h2>
            <p className="card-sub">{t("sales.lead.sub")}</p>
            {!calendarConfig() && <p className="card-note">{t("sales.cal.off")}</p>}
            {leader.by && leader.at && <p className="card-note">{t("sales.tabs.lastBy", { by: leader.by, time: when(leader.at) })}</p>}
            {ok === "leader" && <p className="ok" role="status">{t("admin.saved")}</p>}
            {err === "leader" && <p className="alert" role="alert">{t("sales.c.err.owner")}</p>}
            <form action={setSalesLeader} className="member-form">
              <label className="field"><span className="filter-label">{t("sales.lead.who")}</span>
                <span className="select-wrap"><select name="leader" defaultValue={members.some((m) => m.email === leader.email) ? leader.email : ""}>
                  <option value="">{t("sales.lead.none")}</option>
                  {members.map((m) => <option key={m.email} value={m.email}>{m.name} ({m.email})</option>)}
                </select></span></label>
              <button className="btn" disabled={!hasDashboardDb()}>{t("admin.save")}</button>
            </form>
          </article>

          {waiting.length > 0 && (
            <article className="db-card">
              <h2 className="card-title">{t("sales.tabs.needTitle", { n: waiting.length })}</h2>
              <p className="card-sub">{t(admin ? "sales.tabs.needAdmin" : "sales.tabs.needMember")}</p>
              {admin && (
                <form action={translateSalesTabs}>
                  <button className="btn" disabled={!ai}>{t("sales.tabs.translate")}</button>
                  {!ai && <p className="card-note">{t("sales.tabs.noAi")}</p>}
                </form>
              )}
            </article>
          )}
          <p className="card-note"><Link href="/sales">{t("sales.tabs.back")}</Link></p>
        </div>
      </main>
    </>
  );
}
