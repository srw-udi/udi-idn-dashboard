// /map, /projects, /sales, … — the draft's dummy tabs under the app's own header
// and tab row. This layout stays mounted while moving between them.
import { Header } from "@/components/Header";
import { DummyFrame } from "@/components/DummyFrame";
import { getLang, translator } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { draftLang } from "@/lib/tabs";
import { getTheme } from "@/lib/theme-cookie";

export default async function DummyLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("view");
  const [lang, theme] = await Promise.all([getLang(), getTheme()]);
  return (
    <>
      <Header lang={lang} user={user} />
      {children}
      {/* A new language or theme reloads the frame, so the draft picks it up. */}
      <DummyFrame key={`${lang}-${theme}`} lang={draftLang(lang)} title={translator(lang)("app.title")} />
    </>
  );
}
