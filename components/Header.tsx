import Link from "next/link";
import { setLang, signOutAction } from "@/app/actions";
import { LANGS, translator, type Lang } from "@/lib/i18n";
import { can, type Role } from "@/lib/access";

type Props = { lang: Lang; user?: { email: string; role: Role } | null; current?: "kpi" | "admin" };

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
              {can(user.role, "admin") && (
                <Link href="/admin" aria-current={current === "admin" ? "page" : undefined}>{t("nav.admin")}</Link>
              )}
            </nav>
          )}
        </div>
        <div className="band-meta">
          {user && (
            <span className="who">
              {user.email} · {t(`role.${user.role}`)}
            </span>
          )}
          <form action={setLang} className="lang-switch" role="group" aria-label="Language">
            {LANGS.map((l) => (
              <button key={l.id} name="lang" value={l.id} aria-pressed={l.id === lang}>{l.label}</button>
            ))}
          </form>
          {user && (
            <form action={signOutAction}>
              <button className="chip-btn">{t("user.signOut")}</button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
