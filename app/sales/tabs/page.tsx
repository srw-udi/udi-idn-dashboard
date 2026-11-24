// /sales/tabs — members set the order and names of the tabs inside Sales, for
// everyone. A name typed in one language waits for the others; an admin fills
// them with AI (or anyone types them in that language).
import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/Header";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { hiddenTabs, salesTabs } from "@/lib/settings";
import { TAB_LANGS, type SalesTab } from "@/lib/sales/tabs";
import { canTranslate } from "@/lib/sales/translate";
import { moveSalesTab, renameSalesTab, resetSalesTabs, translateSalesTabs } from "./actions";

export const dynamic = "force-dynamic";

const BUILT_IN: Record<SalesTab, Key> = {
  week: "sales.view.week", plan: "sales.view.plan", clients: "sales.p.clients", partners: "sales.p.partners", rfps: "sales.p.rfps", global: "sales.view.global",
};
const LANG_LABEL: Record<Lang, string> = { en: "EN", id: "ID", ko: "한국어" };
const ERRORS = ["save", "no_ai", "translate"];

export default async function SalesTabsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("edit");
  if ((await hiddenTabs()).includes("sales")) notFound();
  const lang = await getLang();
  const t = translator(lang);
  const { ok, err } = await searchParams;
  const admin = can(user.role, "admin");
  const { tabs, by, at } = await salesTabs();
  const waiting = (Object.keys(tabs.stale) as SalesTab[]).filter((k) => tabs.stale[k]?.length);
  const ai = canTranslate();

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner narrow-wide">
          <article className="db-card">
            <h2 className="card-title">{t("sales.tabs.title")}</h2>
            <p className="card-sub">{t("sales.tabs.sub", { lang: LANG_LABEL[lang] })}</p>
            {by && at && <p className="card-note">{t("sales.tabs.lastBy", { by, time: at.toLocaleString(lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) })}</p>}
            {!hasDashboardDb() && <p className="alert" role="alert">{t("sales.noDb")}</p>}
            {err && ERRORS.includes(err) && <p className="alert" role="alert">{t(`sales.tabs.err.${err}` as Key)}</p>}
            {ok === "translated" ? <p className="ok" role="status">{t("sales.tabs.translated")}</p> : ok && <p className="ok" role="status">{t("admin.saved")}</p>}

            <table className="db-table tabs-table">
              <thead><tr><th>{t("sales.tabs.order")}</th><th>{t("sales.tabs.name", { lang: LANG_LABEL[lang] })}</th><th>{t("sales.tabs.others")}</th></tr></thead>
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
                  </tr>
                ))}
              </tbody>
            </table>
            <form action={resetSalesTabs} className="danger-zone">
              <button className="link-btn">{t("sales.tabs.reset")}</button>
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
