// The app shell: brand, every tab, account, theme and language in one sidebar
// (components/Shell.tsx), and the AI chat. Styles: app/fresh.css.
import Link from "next/link";
import { setLang, setTheme, signOutAction } from "@/app/actions";
import { LANGS, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import type { Viewer } from "@/lib/session";
import { chatCaps, hiddenTabs, topTabs } from "@/lib/settings";
import { chatAllowed, keepFor } from "@/lib/ai/chat-rules";
import { tabLabel } from "@/lib/tab-names";
import { homeHref, tabHref, visibleTabs } from "@/lib/tabs";
import { THEMES, type Theme } from "@/lib/theme";
import { getTheme } from "@/lib/theme-cookie";
import { Shell } from "./Shell";
import { TabNav } from "./TabNav";
import { AiChat, type ChatStrings } from "./AiChat";

type Props = { lang: Lang; user?: Viewer | null; at?: string };   // at: the tab a page belongs to when its address does not say so

// 16px line icons (sun, moon, screen) in the band's text color.
const THEME_ICONS: Record<Theme, React.ReactNode> = {
  light: (
    <>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M3.05 12.95l1.06-1.06M11.89 4.11l1.06-1.06" />
    </>
  ),
  dark: <path d="M13.5 9.6A5.5 5.5 0 0 1 6.4 2.5a5.5 5.5 0 1 0 7.1 7.1Z" />,
  system: (
    <>
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 14.5h5M8 11.5v3" />
    </>
  ),
};

export async function Header({ lang, user, at }: Props) {
  const t = translator(lang);
  const theme = await getTheme();
  const [hidden, top, caps] = await Promise.all([hiddenTabs(), topTabs(), user && !user.anonymous ? chatCaps() : null]);
  // The AI chat: members always, guests (viewers) unless turned off in /admin, like /api/chat
  const chatKeep = user && caps && chatAllowed(caps, user.role) ? keepFor(caps, user.role) : null;
  const tabs = user
    ? [
        // order and names set in /admin; a name not translated yet shows the built-in one
        ...visibleTabs(hidden, top.order).map((v) => ({ href: tabHref(v), label: tabLabel(top, v, lang) ?? t(v === "kpi" ? "nav.kpi" : (`tab.${v}` as Key)) })),
        ...(can(user.role, "admin") ? [{ href: "/admin", label: t("nav.admin") }] : []),
      ]
    : [];
  const settings = <>
    <form action={setTheme} className="lang-switch theme-switch" role="group" aria-label={t("theme.label")}>
      {THEMES.map((th) => (
        <button key={th} name="theme" value={th} aria-pressed={th === theme} aria-label={t(`theme.${th}`)} title={t(`theme.${th}`)}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{THEME_ICONS[th]}</svg>
        </button>
      ))}
    </form>
    <form action={setLang} className="lang-switch" role="group" aria-label="Language">
      {LANGS.map((l) => (
        <button key={l.id} name="lang" value={l.id} aria-pressed={l.id === lang}>{l.label}</button>
      ))}
    </form>
  </>;
  const brand = (
    <Link href={homeHref(hidden, top.order)} className="brand">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG */}
      <img src="/udimpact-logo.svg" alt="UD IMPACT" width={152} height={16} />
      <h1 className="brand-title">{t("app.title")}</h1>
    </Link>
  );
  // Signed out (sign-in, preview of an error): one plain line, no menu
  if (tabs.length === 0) return <header className="topline"><div className="db-inner">{brand}<div className="band-meta">{settings}</div></div></header>;
  return (
      <Shell brand={brand} menu={t("nav.menu")} ask={chatKeep !== null && <AiChat lang={lang} keep={chatKeep} s={chatStrings(t, chatKeep)} />}>
        <TabNav tabs={tabs} at={at} label={t("nav.tabsLabel")} />
        <div className="shell-foot">
          {user && !user.anonymous && <p className="who"><b>{user.email}</b><span>{t(`role.${user.role}`)}</span></p>}
          {user?.anonymous && <p className="who"><b>{t("preview.badge")}</b><Link href="/signin">{t("preview.signIn")}</Link></p>}
          <div className="shell-set">{settings}</div>
          {user && !user.anonymous && <form action={signOutAction}><button className="shell-out">{t("user.signOut")}</button></form>}
        </div>
      </Shell>
  );
}

function chatStrings(t: ReturnType<typeof translator>, keep: number): ChatStrings {
  return {
    open: t("chat.open"), hello: t("chat.hello"), close: t("chat.close"), title: t("chat.title"), sub: t("chat.sub"), newChat: t("chat.new"),
    placeholder: t("chat.placeholder"), send: t("chat.send"), stop: t("chat.stop"), thinking: t("chat.thinking"),
    suggestions: [t("chat.q1"), t("chat.q2"), t("chat.q3"), t("chat.q4")], error: t("chat.error"), off: t("chat.off"), you: t("chat.you"),
    costAnswer: t("chat.costAnswer"), costNoPrice: t("chat.costNoPrice"), spend: t("chat.spend"), spendNoRate: t("chat.spendNoRate"),
    spendUnpriced: t("chat.spendUnpriced"), stopped: t("chat.stopped"),
    history: t("chat.history"), historyNote: t("chat.historyNote", { n: keep }), privacy: t("chat.privacy"), historyEmpty: t("chat.historyEmpty"), del: t("chat.del"), back: t("chat.back"),
    capLine: t("chat.capLine"), capAdmin: t("chat.capAdmin"), capReached: t("chat.capReached"), capNoRate: t("chat.capNoRate"),
  };
}
