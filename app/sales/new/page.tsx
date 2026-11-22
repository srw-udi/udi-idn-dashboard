// Add a deal (editors and admins).
import { Header } from "@/components/Header";
import { SalesDealForm } from "@/components/SalesDealForm";
import { getLang, translator } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { PIPELINES, type PipelineKind } from "@/lib/sales/parse";
import { listDeals } from "@/lib/sales/store";
import { formLabels, pipelineNames, statusOptions } from "../shared";
import { suggestions } from "../suggest";

export const dynamic = "force-dynamic";

export default async function NewDeal({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireRole("edit");
  const lang = await getLang();
  const t = translator(lang);
  const { p } = await searchParams;
  const pipeline: PipelineKind = PIPELINES.includes(p as PipelineKind) ? (p as PipelineKind) : "clients";
  const deals = hasDashboardDb() ? await listDeals({ archived: true }) : [];

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner narrow-wide">
          <article className="db-card">
            <h2 className="card-title">{t("sales.f.newTitle")}</h2>
            <p className="card-sub">{t("sales.f.newSub")}</p>
            <SalesDealForm values={{ pipeline }} statuses={statusOptions(t)} pipelines={pipelineNames(t)} suggest={suggestions(deals)} L={formLabels(t)} />
          </article>
        </div>
      </main>
    </>
  );
}
