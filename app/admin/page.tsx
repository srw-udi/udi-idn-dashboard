import Link from "next/link";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { aiPrices, chatCaps, hiddenTabs, topTabs, trackedCampaignCodes } from "@/lib/settings";
import { aiConfig } from "@/lib/ai/chat";
import { summarizeUsage, type UsageSum } from "@/lib/ai/usage";
import { USAGE_DAYS, keyUsage, recentUsage } from "@/lib/ai/usage-store";
import { campaignLinks } from "@/lib/launchpad/api";
import { MAX_TRACKED, pickerOrder, sharedProgram } from "@/lib/kpi/campaigns";
import { fmtInt } from "@/lib/format";
import { canToggleTabs, parseTopTabs } from "@/lib/tabs";
import { TAB_LANGS, tabLabel } from "@/lib/tab-names";
import { canTranslate } from "@/lib/sales/translate";
import { moveTopTab, removeMember, renameTopTab, resetTopTabs, saveAiPriceRow, saveAiRate, saveChatCap, saveChatGuests, saveMember, saveTrackedCampaigns, setTabHidden, translateTopTabs } from "./actions";

export const dynamic = "force-dynamic";

const LANG_LABEL: Record<Lang, string> = { en: "EN", id: "ID", ko: "한국어" };

const ERRORS = ["outside_domain", "own_role", "last_admin", "bad_role", "no_db", "tabs_owner", "bad_tab", "last_tab", "no_links", "bad_price", "bad_cap", "bad_keep", "no_ai", "translate"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("admin");
  const lang = await getLang();
  const t = translator(lang);
  const [members, caps] = await Promise.all([listMembers(), chatCaps()]);
  const { ok, err } = await searchParams;
  const tabOwner = canToggleTabs(user.email);
  const [hidden, top] = tabOwner ? await Promise.all([hiddenTabs(), topTabs()]) : [[], parseTopTabs(null)];
  const waitingTabs = Object.keys(top.stale).length;
  const [links, tracked, usage, prices, netra] = await Promise.all([campaignLinks(), trackedCampaignCodes(), recentUsage(), aiPrices(), keyUsage()]);
  const ai = aiConfig();
  const sum = usage ? summarizeUsage(prices.prices, usage) : null;
  // Models to price: the configured ones, those used in the last 30 days, and those already priced.
  const models = [...new Set([...(ai?.models ?? []), ...(sum?.byModel.map((m) => m.key) ?? []), ...Object.keys(prices.prices)])];
  const usd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;
  // USD on one line, rupiah under it (when a rate is set); * = some calls have no price yet.
  const money = (s: UsageSum) => s.calls === 0 || (s.unpriced > 0 && s.usd === 0) ? "–" : (
    <span className="money">{usd(s.usd)}{s.unpriced > 0 && " *"}{prices.rate ? <span className="money-idr">Rp{fmtInt(Math.round(s.usd * prices.rate))}</span> : null}</span>
  );
  const tok = (n: number) => fmtInt(n);
  const wib = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(11, 16);
  // By Jakarta day: our log and Netra's own count side by side, every day either has, newest first.
  const logDays = new Map((sum?.byDay ?? []).map((d) => [d.key, d]));
  const netraDays = new Map((netra?.daily ?? []).map((d) => [d.day, d]));
  const days = [...new Set([...logDays.keys(), ...netraDays.keys()])].sort().reverse().slice(0, USAGE_DAYS)
    .map((day) => ({ day, log: logDays.get(day) ?? null, nd: netraDays.get(day) ?? null }));
  // "Today" = the Jakarta day of the latest Netra reading.
  const netraToday = netra ? netraDays.get(new Date(new Date(netra.lifetime.fetchedAt).getTime() + 7 * 3600e3).toISOString().slice(0, 10)) ?? null : null;

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh">
        <div className="db-inner narrow-wide">
          <Hero title={t("admin.title")} sub={<p className="mast-lead">{t("admin.sub")}</p>} jump={[
            { href: "#import", label: t("imp.title") }, { href: "#chat-caps", label: t("caps.title") }, { href: "#ai-usage", label: t("usage.title") },
            { href: "#campaigns", label: t("camp.pick.title") }, ...(canToggleTabs(user.email) ? [{ href: "#tabs", label: t("tabs.title") }] : []),
          ]} />
          <article className="db-card" id="members">
            {err && ERRORS.includes(err) && <p className="alert" role="alert">{t(`admin.err.${err}` as Key)}</p>}
            {ok && <p className="ok" role="status">{t("admin.saved")}</p>}
            {!hasDashboardDb() && <p className="card-note">{t("admin.noDb")}</p>}

            {members.length === 0 ? <p>{t("admin.empty")}</p> : (
              <table className="db-table">
                <thead><tr><th>{t("admin.email")}</th><th>{t("admin.role")}</th><th></th></tr></thead>
                <tbody>
                  {members.map((m) => {
                    const self = m.email === user.email;
                    return (
                      <tr key={m.email}>
                        <td data-label={t("admin.email")}>{m.email}{self && <span className="muted"> ({t("admin.you")})</span>}</td>
                        <td data-label={t("admin.role")}>{t(`role.${m.role}` as Key)}</td>
                        <td className="num">
                          {!self && (
                            <form action={removeMember}>
                              <input type="hidden" name="email" value={m.email} />
                              <button className="link-btn">{t("admin.remove")}</button>
                            </form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            <form action={saveMember} className="member-form">
              <h3 className="panel-title">{t("admin.add")}</h3>
              <label className="field">
                <span className="filter-label">{t("admin.email")}</span>
                <input name="email" type="email" required placeholder="name@udimpact.ai" pattern=".+@udimpact\.ai" />
              </label>
              <label className="field">
                <span className="filter-label">{t("admin.role")}</span>
                <span className="select-wrap">
                  <select name="role" defaultValue="editor">
                    <option value="editor">{t("role.editor")}</option>
                    <option value="admin">{t("role.admin")}</option>
                  </select>
                </span>
              </label>
              <button className="btn">{t("admin.save")}</button>
            </form>
          </article>

          <article className="db-card" id="import">
            <h2 className="card-title">{t("imp.title")}</h2>
            <p className="card-sub">{t("imp.adminCard")}</p>
            <p><Link href="/admin/sales">{t("imp.open")}</Link></p>
          </article>

          <article className="db-card" id="chat-caps">
            <h2 className="card-title">{t("caps.title")}</h2>
            <p className="card-sub">{t("caps.sub")}</p>
            {ok === "caps" && <p className="empty-ok" role="status">{t("usage.saved")}</p>}
            {!prices.rate && <p className="card-note">{t("caps.noRate")}</p>}
            <form action={saveChatCap} className="member-form">
              <input type="hidden" name="email" value="" />
              <label className="field"><span className="filter-label">{t("caps.default")}</span>
                <input name="idr" inputMode="numeric" defaultValue={caps.defaultIdr ?? ""} placeholder={t("caps.none")} /></label>
              <button type="submit" className="btn" disabled={!hasDashboardDb()}>{t("camp.pick.save")}</button>
            </form>
            <h3 className="panel-title">{t("caps.guests")}</h3>
            <p className="card-note">{t("caps.guestsSub")}</p>
            <form action={saveChatGuests} className="member-form">
              <label className="check"><input type="checkbox" name="guestsOn" defaultChecked={caps.guestsOn} /> {t("caps.guestsOn")}</label>
              <label className="field"><span className="filter-label">{t("caps.guestDaily")}</span>
                <input name="guestIdr" inputMode="numeric" defaultValue={caps.guestIdr ?? ""}
                  placeholder={caps.defaultIdr !== null ? `${t("caps.useDefault")} (Rp${fmtInt(caps.defaultIdr)})` : t("caps.none")} /></label>
              <label className="field"><span className="filter-label">{t("caps.keepMember")}</span>
                <input name="keepMember" className="price-in" inputMode="numeric" defaultValue={caps.keepMember} /></label>
              <label className="field"><span className="filter-label">{t("caps.keepGuest")}</span>
                <input name="keepGuest" className="price-in" inputMode="numeric" defaultValue={caps.keepGuest} /></label>
              <button type="submit" className="btn" disabled={!hasDashboardDb()}>{t("camp.pick.save")}</button>
            </form>
            <p className="card-note">{t("caps.keepNote")}</p>
            <div className="table-wrap caps-table"><table className="db-table usage-grid">
              <thead><tr><th>{t("caps.person")}</th><th>{t("caps.daily")}</th><th></th></tr></thead>
              <tbody>
                {members.map((m) => {
                  const f = `cap-${m.email}`;
                  const own = caps.people[m.email.toLowerCase()];
                  return (
                    <tr key={m.email}>
                      <td className="cell-wrap">{m.email.split("@")[0]}<span className="pick-sub"> · {t(`role.${m.role}` as Key)}</span>
                        <form id={f} action={saveChatCap}><input type="hidden" name="email" value={m.email} /></form></td>
                      <td data-label={t("caps.daily")}>{m.role === "admin" ? <span className="card-note">{t("caps.adminNone")}</span>
                        : <input form={f} name="idr" className="price-in" inputMode="numeric" defaultValue={own ?? ""} placeholder={caps.defaultIdr !== null ? `${t("caps.useDefault")} (Rp${fmtInt(caps.defaultIdr)})` : t("caps.none")} aria-label={`${m.email} ${t("caps.daily")}`} />}</td>
                      <td className="num">{m.role !== "admin" && <button form={f} type="submit" className="link-btn" disabled={!hasDashboardDb()}>{t("camp.pick.save")}</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </article>

          <article className="db-card" id="ai-usage">
            <h2 className="card-title">{t("usage.title")}</h2>
            <p className="card-sub">{t("usage.sub", { days: USAGE_DAYS })}</p>
            {ok === "ai" && <p className="empty-ok" role="status">{t("usage.saved")}</p>}
            {!ai && <p className="card-note">{t("usage.off")}</p>}
            {!sum ? <p className="card-note">{t(hasDashboardDb() ? "usage.noTable" : "tabs.noDb")}</p> : sum.total.calls === 0 ? <p className="card-sub">{t("usage.none", { days: USAGE_DAYS })}</p> : (
              <>
                <div className="usage-stats">
                  <p><span className="act-k">{t("usage.calls")}</span><b>{fmtInt(sum.total.calls)}</b>{sum.total.failed > 0 && <span className="stat-sub">{t("usage.failed", { n: fmtInt(sum.total.failed) })}</span>}</p>
                  <p><span className="act-k">{t("usage.tokensIn")}</span><b>{tok(sum.total.prompt)}</b>{sum.total.cached > 0 && <span className="stat-sub">{t("usage.cachedOf", { n: tok(sum.total.cached) })}</span>}</p>
                  <p><span className="act-k">{t("usage.tokensOut")}</span><b>{tok(sum.total.completion)}</b></p>
                  <p><span className="act-k">{t("usage.cost")}</span><b>{money(sum.total)}</b></p>
                  {netraToday && <p><span className="act-k">{t("usage.netraToday")}</span><b>{tok(netraToday.total)}</b>{netraToday.partial && <span className="stat-sub">{t("usage.since", { hm: wib(netraToday.since) })}</span>}</p>}
                </div>
                {sum.total.unpriced > 0 && <p className="card-note">{t("usage.unpriced", { n: fmtInt(sum.total.unpriced) })}</p>}
                {([["usage.byFeature", sum.byFeature, (k: string) => t(`usage.feature.${k}` as Key)], ["usage.byModel", sum.byModel, (k: string) => k], ...(sum.byUser.length ? [["usage.byUser", sum.byUser, (k: string) => k.split("@")[0]] as const] : [])] as const).map(([title, rows, label]) => (
                  <div key={title} className="usage-table">
                    <h3 className="panel-title">{t(title)}</h3>
                    <div className="table-wrap"><table className="db-table usage-grid">
                      <thead><tr><th></th><th className="num">{t("usage.calls")}</th><th className="num">{t("usage.tokensIn")}</th><th className="num">{t("usage.tokensOut")}</th><th className="num">{t("usage.cost")}</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.key}>
                            <td className="cell-wrap">{label(r.key)}</td>
                            <td className="num" data-label={t("usage.calls")}><span>{fmtInt(r.calls)}{r.failed > 0 && <span className="card-note nowrap"> ({t("usage.failedShort", { n: r.failed })})</span>}</span></td>
                            <td className="num" data-label={t("usage.tokensIn")}>{tok(r.prompt)}</td>
                            <td className="num" data-label={t("usage.tokensOut")}>{tok(r.completion)}</td>
                            <td className="num" data-label={t("usage.cost")}>{money(r)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                  </div>
                ))}
                <p className="card-note">{t("usage.estimate")}</p>
              </>
            )}
            {days.length > 0 && (
              <div className="usage-table">
                <h3 className="panel-title">{t("usage.byDay")}</h3>
                <div className="table-wrap"><table className="db-table usage-grid">
                  <thead><tr><th></th><th className="num">{t("usage.calls")}</th><th className="num">{t("usage.tokensLog")}</th><th className="num">{t("usage.tokensNetra")}</th><th className="num">{t("usage.cost")}</th></tr></thead>
                  <tbody>
                    {days.map(({ day, log, nd }) => (
                      <tr key={day}>
                        <td>{day}</td>
                        <td className="num" data-label={t("usage.calls")}><span>{log ? fmtInt(log.calls) : "–"}{log && log.failed > 0 && <span className="card-note nowrap"> ({t("usage.failedShort", { n: log.failed })})</span>}</span></td>
                        <td className="num" data-label={t("usage.tokensLog")}>{log ? tok(log.prompt + log.completion) : "–"}</td>
                        <td className="num" data-label={t("usage.tokensNetra")}>{nd ? <span className="money">{tok(nd.total)}{nd.partial && <span className="money-idr">{t("usage.since", { hm: wib(nd.since) })}</span>}</span> : "–"}</td>
                        <td className="num" data-label={t("usage.cost")}>{log ? money(log) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
                <p className="card-note">{t("usage.dayNote")}</p>
              </div>
            )}
            {netra && <p className="card-note">{t("usage.netra", { total: tok(netra.lifetime.total), input: tok(netra.lifetime.input), output: tok(netra.lifetime.output), date: netra.lifetime.asOf?.slice(0, 10) ?? "–" })}</p>}

            <h3 className="panel-title usage-prices">{t("usage.prices")}</h3>
            <p className="card-sub">{t("usage.pricesSub")}</p>
            {models.length === 0 ? <p className="card-note">{t("usage.noModels")}</p> : (
              <div className="table-wrap"><table className="db-table">
                <thead><tr><th>{t("usage.model")}</th><th>{t("usage.pIn")}</th><th>{t("usage.pCached")}</th><th>{t("usage.pOut")}</th><th></th></tr></thead>
                <tbody>
                  {models.map((m) => {
                    const p = prices.prices[m];
                    const f = `price-${m}`;
                    return (
                      <tr key={m}>
                        <td>{m}<form id={f} action={saveAiPriceRow}><input type="hidden" name="model" value={m} /></form></td>
                        <td data-label={t("usage.pIn")}><input form={f} name="input" className="price-in" inputMode="decimal" defaultValue={p?.input ?? ""} aria-label={`${m} ${t("usage.pIn")}`} /></td>
                        <td data-label={t("usage.pCached")}><input form={f} name="cached" className="price-in" inputMode="decimal" defaultValue={p?.cached ?? ""} aria-label={`${m} ${t("usage.pCached")}`} /></td>
                        <td data-label={t("usage.pOut")}><input form={f} name="output" className="price-in" inputMode="decimal" defaultValue={p?.output ?? ""} aria-label={`${m} ${t("usage.pOut")}`} /></td>
                        <td className="num"><button form={f} type="submit" className="link-btn" disabled={!hasDashboardDb()}>{t("camp.pick.save")}</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            )}
            <form action={saveAiRate} className="member-form">
              <label className="field"><span className="filter-label">{t("usage.rate")}</span>
                <input name="rate" inputMode="decimal" defaultValue={prices.rate ?? ""} placeholder="16000" /></label>
              <button type="submit" className="btn" disabled={!hasDashboardDb()}>{t("camp.pick.save")}</button>
            </form>
            {prices.by && prices.at && <p className="card-note">{t("camp.pick.last", { by: prices.by, date: prices.at.toISOString().slice(0, 10) })}</p>}
          </article>

          <article className="db-card" id="campaigns">
            <h2 className="card-title">{t("camp.pick.title")}</h2>
            <p className="card-sub">{t("camp.pick.sub", { max: MAX_TRACKED })}</p>
            {ok === "campaigns" && <p className="empty-ok" role="status">{t("camp.pick.saved")}</p>}
            {links.state !== "ok" ? <p className="card-note">{t(links.state === "off" ? "link.off" : "link.failed")}</p> : (
              <form action={saveTrackedCampaigns}>
                {(() => {
                  const program = sharedProgram(links.list);
                  const chosen = links.list.filter((c) => tracked.codes.includes(c.code)).length;
                  return <p className="card-note">{program ? t("camp.pick.program1", { program }) : null} {t("camp.pick.count", { n: chosen, max: MAX_TRACKED })}</p>;
                })()}
                <div className="table-wrap">
                  <table className="db-table pick-table">
                    <thead><tr><th aria-label={t("camp.pick.show")}></th><th>{t("camp.pick.link")}</th><th className="num">{t("camp.pick.accounts")}</th></tr></thead>
                    <tbody>
                      {pickerOrder(links.list, tracked.codes).map((c) => {
                        const id = `pick-${c.id}`;
                        const program = sharedProgram(links.list);
                        return (
                          <tr key={c.id}>
                            <td className="pick-box"><input id={id} type="checkbox" name="code" value={c.code} defaultChecked={tracked.codes.includes(c.code)} disabled={!hasDashboardDb()} /></td>
                            <td className="pick-link" data-label={t("camp.pick.link")}>
                              <label htmlFor={id}>
                                <span><b>{c.code}</b>{c.programs.length > 1 && <> <span className="chip plain">{t("camp.pick.multi", { n: c.programs.length })}</span></>}{!c.active && <> <span className="chip plain">{t("camp.pick.off")}</span></>}</span>
                                {(c.label || !program) && <span className="pick-sub">{[c.label, program ? null : c.programs.map((p) => p.name).join(" + ")].filter(Boolean).join(" · ")}</span>}
                              </label>
                            </td>
                            <td className="num" data-label={t("camp.pick.accounts")}>{fmtInt(c.totals.accounts)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!hasDashboardDb() ? <p className="card-note">{t("tabs.noDb")}</p>
                  : <button type="submit" className="btn">{t("camp.pick.save")}</button>}
                {tracked.by && tracked.at && <p className="card-note">{t("camp.pick.last", { by: tracked.by, date: tracked.at.toISOString().slice(0, 10) })}</p>}
              </form>
            )}
          </article>

          {tabOwner && (
            <article className="db-card" id="tabs">
              <h2 className="card-title">{t("tabs.title")}</h2>
              <p className="card-sub">{t("tabs.sub")} {t("tabs.orderSub", { lang: LANG_LABEL[lang] })}</p>
              {!hasDashboardDb() && <p className="card-note">{t("tabs.noDb")}</p>}
              {ok === "translated" && <p className="empty-ok" role="status">{t("sales.tabs.translated")}</p>}
              <table className="db-table tabs-table">
                <thead><tr><th>{t("sales.tabs.order")}</th><th>{t("tabs.tab")}</th><th>{t("sales.tabs.name", { lang: LANG_LABEL[lang] })}</th><th>{t("tabs.state")}</th><th></th></tr></thead>
                <tbody>
                  {top.order.map((tab, i) => {
                    const isHidden = hidden.includes(tab);
                    return (
                      <tr key={tab}>
                        <td data-label={t("sales.tabs.order")}>
                          <span className="tabs-move">
                            <form action={moveTopTab}><input type="hidden" name="tab" value={tab} /><input type="hidden" name="dir" value="up" />
                              <button className="btn btn-inline btn-quiet" disabled={i === 0 || !hasDashboardDb()} aria-label={t("sales.tabs.up")}>↑</button></form>
                            <form action={moveTopTab}><input type="hidden" name="tab" value={tab} /><input type="hidden" name="dir" value="down" />
                              <button className="btn btn-inline btn-quiet" disabled={i === top.order.length - 1 || !hasDashboardDb()} aria-label={t("sales.tabs.down")}>↓</button></form>
                            <span className="muted">{i + 1}</span>
                          </span>
                        </td>
                        <td data-label={t("tabs.tab")}>{t(`tabs.name.${tab}` as Key)}</td>
                        <td data-label={t("sales.tabs.name", { lang: LANG_LABEL[lang] })}>
                          <form action={renameTopTab} className="plan-form">
                            <input type="hidden" name="tab" value={tab} /><input type="hidden" name="lang" value={lang} />
                            <input name="name" maxLength={40} defaultValue={tabLabel(top, tab, lang) ?? ""} placeholder={t(`tabs.name.${tab}` as Key)}
                                   aria-label={t("sales.tabs.name", { lang: LANG_LABEL[lang] })} className="tabs-name" />
                            <button className="btn btn-inline btn-quiet" disabled={!hasDashboardDb()}>{t("sales.pl.save")}</button>
                          </form>
                          {TAB_LANGS.some((l) => top.stale[tab]?.includes(l)) && <span className="chip plain plan-tag is-warn">{t("sales.tabs.waiting")}</span>}
                        </td>
                        <td data-label={t("tabs.state")}>{t(isHidden ? "tabs.hidden" : "tabs.shown")}</td>
                        <td className="num">
                          <form action={setTabHidden}>
                            <input type="hidden" name="tab" value={tab} />
                            <input type="hidden" name="hide" value={isHidden ? "0" : "1"} />
                            <button className="link-btn" disabled={!hasDashboardDb()}>{t(isHidden ? "tabs.show" : "tabs.hide")}</button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {waitingTabs > 0 && (
                <form action={translateTopTabs} className="deal-actions">
                  <button className="btn btn-inline" disabled={!canTranslate()}>{t("sales.tabs.translate")} ({waitingTabs})</button>
                  {!canTranslate() && <span className="card-note">{t("sales.tabs.noAi")}</span>}
                </form>
              )}
              <form action={resetTopTabs} className="danger-zone">
                <button className="link-btn" disabled={!hasDashboardDb()}>{t("sales.tabs.reset")}</button>
              </form>
            </article>
          )}
        </div>
      </main>
    </>
  );
}
