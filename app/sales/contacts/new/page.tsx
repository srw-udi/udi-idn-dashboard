// Add a contact (editors and admins).
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { SalesContactForm } from "@/components/SalesContactForm";
import { getLang, translator } from "@/lib/i18n";
import { TRACK_TAB, trackHref, type Track } from "@/lib/sales/track";
import { requireRole } from "@/lib/session";
import { picMembers } from "../../shared";
import { contactLabels, kindOptions } from "../labels";

export const dynamic = "force-dynamic";

export default async function NewContact({ searchParams }: { searchParams: Promise<{ track?: string }> }) {
  const user = await requireRole("edit");
  const track: Track = (await searchParams).track === "non_sales" ? "non_sales" : "sales";
  const list = `${trackHref(track)}?view=contacts`;
  if ((await hiddenTabs()).includes(TRACK_TAB[track])) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  const members = await picMembers();
  const me = members.some((m) => m.email === user.email) ? user.email : "";   // a new contact is yours by default
  return (
    <>
      <Header lang={lang} user={user} at={trackHref(track)} />
      <main className="db-main fresh sx">
        <div className="db-inner narrow-wide">
          <Hero title={t("sales.c.newTitle")} sub={<p className="mast-lead">{t("sales.f.newSub")}</p>} back={{ href: list, label: t("sales.c.back") }} />
          <article className="db-card">
            <SalesContactForm values={{ kind: track === "sales" ? "revenue" : "non_revenue", owner: me }} kinds={kindOptions(t)} members={members} L={contactLabels(t)} cancel={list} />
          </article>
        </div>
      </main>
    </>
  );
}
