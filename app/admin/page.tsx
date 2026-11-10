import { Header } from "@/components/Header";
import { getLang, translator, type Key } from "@/lib/i18n";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { removeMember, saveMember } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS = ["outside_domain", "own_role", "last_admin", "bad_role", "no_db"];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("admin");
  const lang = await getLang();
  const t = translator(lang);
  const members = await listMembers();
  const { ok, err } = await searchParams;

  return (
    <>
      <Header lang={lang} user={user} current="admin" />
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
        </div>
      </main>
    </>
  );
}
