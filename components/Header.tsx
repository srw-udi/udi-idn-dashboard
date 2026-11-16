// The app shell's top: UD IMPACT band (title, account, language) and one tab
// row for everything — Action AI (live data) and the draft's tabs (dummy data).
import Link from "next/link";
import { setLang, signOutAction } from "@/app/actions";
import { LANGS, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import type { Viewer } from "@/lib/session";
import { hiddenTabs } from "@/lib/settings";
import { visibleDummyViews } from "@/lib/tabs";
import { TabNav } from "./TabNav";

type Props = { lang: Lang; user?: Viewer | null };

export async function Header({ lang, user }: Props) {
  const t = translator(lang);
  const tabs = user
    ? [
        { href: "/", label: t("nav.kpi") },
        ...visibleDummyViews(await hiddenTabs()).map((v) => ({ href: `/${v}`, label: t(`tab.${v}` as Key) })),
        ...(can(user.role, "admin") ? [{ href: "/admin", label: t("nav.admin") }] : []),
      ]
    : [];
  return (
    <>
      <header className="band">
        <div className="db-inner">
          <Link href="/" className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG */}
            <img src="/udimpact-logo.svg" alt="UD IMPACT" width={152} height={16} />
            <h1 className="brand-title">{t("app.title")}</h1>
          </Link>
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
      {tabs.length > 0 && <TabNav tabs={tabs} label={t("nav.tabsLabel")} />}
    </>
  );
}
