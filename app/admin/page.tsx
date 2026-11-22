import Link from "next/link";
import { Header } from "@/components/Header";
import { getLang, translator, type Key } from "@/lib/i18n";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { hiddenTabs } from "@/lib/settings";
import { TOGGLEABLE_TABS, canToggleTabs } from "@/lib/tabs";
import { removeMember, saveMember, setTabHidden } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS = ["outside_domain", "own_role", "last_admin", "bad_role", "no_db", "tabs_owner", "bad_tab", "last_tab"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("admin");
  const lang = await getLang();
  const t = translator(lang);
  const members = await listMembers();
  const { ok, err } = await searchParams;
  const tabOwner = canToggleTabs(user.email);
  const hidden = tabOwner ? await hiddenTabs() : [];

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner narrow">
          <article className="db-card">
            <h2 className="card-title">{t("admin.title")}</h2>
            <p className="card-sub">{t("admin.sub")}</p>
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

          <article className="db-card">
            <h2 className="card-title">{t("imp.title")}</h2>
            <p className="card-sub">{t("imp.adminCard")}</p>
            <p><Link href="/admin/sales">{t("imp.open")}</Link></p>
          </article>

          {tabOwner && (
            <article className="db-card">
              <h2 className="card-title">{t("tabs.title")}</h2>
              <p className="card-sub">{t("tabs.sub")}</p>
              {!hasDashboardDb() && <p className="card-note">{t("tabs.noDb")}</p>}
              <table className="db-table">
                <thead><tr><th>{t("tabs.tab")}</th><th>{t("tabs.state")}</th><th></th></tr></thead>
                <tbody>
                  {TOGGLEABLE_TABS.map((tab) => {
                    const isHidden = hidden.includes(tab);
                    return (
                      <tr key={tab}>
                        <td data-label={t("tabs.tab")}>{t(`tabs.name.${tab}` as Key)}</td>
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
            </article>
          )}
        </div>
      </main>
    </>
  );
}
