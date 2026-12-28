// Add a contact (editors and admins).
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { SalesContactForm } from "@/components/SalesContactForm";
import { getLang, translator } from "@/lib/i18n";
import { requireRole } from "@/lib/session";
import { picMembers } from "../../shared";
import { contactLabels, kindOptions } from "../labels";

export const dynamic = "force-dynamic";

export default async function NewContact() {
  const user = await requireRole("edit");
  if ((await hiddenTabs()).includes("sales")) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  const members = await picMembers();
  const me = members.some((m) => m.email === user.email) ? user.email : "";   // a new contact is yours by default
  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh sx">
        <div className="db-inner narrow-wide">
          <Hero title={t("sales.c.newTitle")} sub={<p className="mast-lead">{t("sales.f.newSub")}</p>} back={{ href: "/sales?view=contacts", label: t("sales.c.back") }} />
          <article className="db-card">
            <SalesContactForm values={{ kind: "revenue", owner: me }} kinds={kindOptions(t)} members={members} L={contactLabels(t)} cancel="/sales?view=contacts" />
          </article>
        </div>
      </main>
    </>
  );
}
