// Add a contact (editors and admins).
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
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
      <main className="db-main">
        <div className="db-inner narrow-wide">
          <article className="db-card">
            <h2 className="card-title">{t("sales.c.newTitle")}</h2>
            <p className="card-sub">{t("sales.f.newSub")}</p>
            <SalesContactForm values={{ kind: "revenue", owner: me }} kinds={kindOptions(t)} members={members} L={contactLabels(t)} cancel="/sales?view=contacts" />
          </article>
        </div>
      </main>
    </>
  );
}
