// Add a deal (editors and admins).
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { SalesDealForm } from "@/components/SalesDealForm";
import { getLang, translator } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { PIPELINES, type PipelineKind } from "@/lib/sales/parse";
import { suggestionValues } from "@/lib/sales/store";
import { formLabels, picMembers, pipelineNames, statusOptions } from "../shared";

export const dynamic = "force-dynamic";

export default async function NewDeal({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireRole("edit");
  if ((await hiddenTabs()).includes("sales")) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  const { p } = await searchParams;
  const pipeline: PipelineKind = PIPELINES.includes(p as PipelineKind) ? (p as PipelineKind) : "clients";
  const [suggest, members] = await Promise.all([hasDashboardDb() ? suggestionValues() : { segments: [] }, picMembers()]);
  const me = members.some((m) => m.email === user.email) ? user.email : "";   // a new lead is yours by default

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh sx">
        <div className="db-inner narrow-wide">
          <Hero title={t("sales.f.newTitle")} sub={<p className="mast-lead">{t("sales.f.newSub")}</p>} back={{ href: `/sales?p=${pipeline}`, label: t("sales.set.back") }} />
          <article className="db-card">
            <SalesDealForm values={{ pipeline, country: "Indonesia", pic: me }} statuses={statusOptions(t)} pipelines={pipelineNames(t)} suggest={suggest} members={members} L={formLabels(t)} />
          </article>
        </div>
      </main>
    </>
  );
}
