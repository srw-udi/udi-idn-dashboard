import Link from "next/link";
import { setLang, signOutAction } from "@/app/actions";
import { LANGS, translator, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import type { Viewer } from "@/lib/session";

type Props = { lang: Lang; user?: Viewer | null; current?: "kpi" | "admin" };

export function Header({ lang, user, current }: Props) {
  const t = translator(lang);
  return (
    <header className="band">
      <div className="db-inner">
        <div className="brand">
          <h1 className="brand-title">{t("app.title")}</h1>
          {user && (
            <nav className="band-nav" aria-label={t("app.title")}>
              <Link href="/" aria-current={current === "kpi" ? "page" : undefined}>{t("nav.kpi")}</Link>
              {/* Plain <a>: /tabs is a separate HTML page, not a route of this app shell */}
              <a href="/tabs#priorities">{t("nav.tabs")}</a>
              {can(user.role, "admin") && (
                <Link href="/admin" aria-current={current === "admin" ? "page" : undefined}>{t("nav.admin")}</Link>
              )}
            </nav>
          )}
        </div>
        <div className="band-meta">
          {user && !user.anonymous && (
            <span className="who">
              {user.email} · {t(`role.${user.role}`)}
            </span>
          )}
          {user?.anonymous && (
            <>
              <span className="dummy">{t("preview.badge")}</span>
              <Link className="chip-btn" href="/signin">{t("preview.signIn")}</Link>
            </>
          )}
          <form action={setLang} className="lang-switch" role="group" aria-label="Language">
            {LANGS.map((l) => (
              <button key={l.id} name="lang" value={l.id} aria-pressed={l.id === lang}>{l.label}</button>
            ))}
          </form>
          {user && !user.anonymous && (
            <form action={signOutAction}>
              <button className="chip-btn">{t("user.signOut")}</button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
