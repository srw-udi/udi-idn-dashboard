import { redirect } from "next/navigation";
import { devSignIn, signInWithGoogle } from "@/app/actions";
import { SEED_MEMBERS, devLoginEnabled } from "@/lib/access";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { getLang, translator } from "@/lib/i18n";
import { currentUser } from "@/lib/session";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  // Only a session inside the domain counts; anything else stays here (no loop).
  if (await currentUser()) redirect("/");
  const lang = await getLang();
  const t = translator(lang);
  const { error } = await searchParams;
  return (
    <>
      <Header lang={lang} />
      <main className="db-main fresh">
        <div className="db-inner narrow">
          <Hero title={t("signin.title")} sub={<p className="mast-lead">{t("signin.body")}</p>} />
          <article className="db-card">
            {error && <p className="alert" role="alert">{t(error === "AccessDenied" ? "signin.denied" : "signin.error")}</p>}
            <form action={signInWithGoogle}>
              <button className="btn">{t("signin.button")}</button>
            </form>
          </article>
          {devLoginEnabled() && (
            <article className="db-card dev-card">
              <h2 className="card-title">{t("signin.dev.title")}</h2>
              <p className="card-sub">{t("signin.dev.body")}</p>
              {[...SEED_MEMBERS.map((m) => m.email), "viewer@udimpact.ai"].map((email) => (
                <form key={email} action={devSignIn}>
                  <input type="hidden" name="email" value={email} />
                  <button className="link-btn dev-btn">{t("signin.dev.button", { email })}</button>
                </form>
              ))}
            </article>
          )}
        </div>
      </main>
    </>
  );
}
