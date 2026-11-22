import Link from "next/link";
import { Header } from "@/components/Header";
import { getLang, translator } from "@/lib/i18n";
import { currentUser } from "@/lib/session";

export default async function Forbidden() {
  const lang = await getLang();
  const t = translator(lang);
  return (
    <>
      <Header lang={lang} user={await currentUser()} />
      <main className="db-main">
        <div className="db-inner narrow">
          <article className="db-card">
            <h2 className="card-title">{t("forbidden.title")}</h2>
            <p className="card-sub">{t("forbidden.body")}</p>
            <p><Link href="/">{t("forbidden.back")}</Link></p>
          </article>
        </div>
      </main>
    </>
  );
}
