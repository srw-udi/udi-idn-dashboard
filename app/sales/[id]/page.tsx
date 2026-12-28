// One deal: edit it, see its history, archive or restore it (editors), delete
// it for good (admins).
import { notFound } from "next/navigation";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { SalesDealForm } from "@/components/SalesDealForm";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { formatLinks } from "@/lib/sales/deals";
import { getDeal, suggestionValues } from "@/lib/sales/store";
import { archiveDeal, removeDeal } from "../actions";
import { formLabels, picMembers, picValue, pipelineNames, statusName, statusOptions } from "../shared";

export const dynamic = "force-dynamic";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export default async function EditDeal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireRole("edit");
  if ((await hiddenTabs()).includes("sales")) notFound();   // tab hidden in /admin
  const lang = await getLang();
  const t = translator(lang);
  if (!hasDashboardDb()) notFound();
  const { id } = await params;
  const { err } = await searchParams;
  const [found, suggest, members] = await Promise.all([getDeal(id), suggestionValues(), picMembers()]);
  if (!found) notFound();
  const { deal: d, row, events } = found;

  const values: Record<string, string> = {
    id: d.id, version: row.updatedAt.toISOString(), pipeline: d.pipeline, org: d.org, statusId: d.statusId,
    segment: d.segment, pic: picValue(d.pic),
    contactName: d.contact.name, contactRole: d.contact.role, contactEmail: d.contact.email, contactWa: d.contact.wa,
    ...(d.fields as Record<string, string>), links: formatLinks(d.links),
    ...Object.fromEntries(Object.entries(d.global).map(([k, v]) => [k, v === null ? "" : String(v)])),
  };
  const when = (at: Date) => at.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const fieldName = (f: string) => t(`sales.f.${f}` as Key);

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh sx">
        <div className="db-inner narrow-wide">
          <Hero title={<>{d.org}{d.archived && <span className="chip plain sales-arch">{t("sales.archived")}</span>}</>} back={{ href: `/sales?p=${d.pipeline}`, label: t("sales.set.back") }}
            sub={<p className="mast-lead">{t("sales.f.editSub", { by: row.updatedBy, time: when(row.updatedAt) })}</p>}
            facts={[{ label: t("sales.f.pipeline"), value: pipelineNames(t)[d.pipeline] }, { label: t("sales.f.statusId"), value: statusName(t, d.statusId) }]} />
          <article className="db-card">
            <SalesDealForm values={values} statuses={statusOptions(t)} pipelines={pipelineNames(t)} suggest={suggest} members={members} L={formLabels(t)} />
          </article>

          <article className="db-card">
            <h2 className="card-title">{t("sales.history")}</h2>
            <ul className="history">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="muted">{when(e.at)} · {e.by}</span>{" "}
                  {e.kind === "status"
                    ? t("sales.ev.status", { from: statusName(t, e.fromStatus ?? ""), to: statusName(t, e.toStatus ?? "") })
                    : e.kind === "global" || (e.kind === "imported" && (e.fromStatus || !e.toStatus))
                      ? <>{t(e.kind === "global" ? "sales.ev.global" : "sales.ev.sheet")}{e.fromStatus && e.toStatus && <> · {t("sales.ev.status", { from: statusName(t, e.fromStatus), to: statusName(t, e.toStatus) })}</>}</>
                      : t(`sales.ev.${e.kind}` as Key, { status: statusName(t, e.toStatus ?? "") })}
                  {e.fields.length > 0 && <> · {e.fields.map(fieldName).join(", ")}</>}
                </li>
              ))}
            </ul>
          </article>

          <article className="db-card">
            <h2 className="card-title">{t(d.archived ? "sales.restoreTitle" : "sales.archiveTitle")}</h2>
            <p className="card-sub">{t(d.archived ? "sales.restoreSub" : "sales.archiveSub")}</p>
            <form action={archiveDeal}>
              <input type="hidden" name="id" value={d.id} />
              {d.archived && <input type="hidden" name="restore" value="1" />}
              <button className="btn btn-quiet">{t(d.archived ? "sales.restore" : "sales.archive")}</button>
            </form>
            {can(user.role, "admin") && (
              <form action={removeDeal} className="danger-zone">
                <input type="hidden" name="id" value={d.id} />
                {err === "confirm" && <p className="alert" role="alert">{t("sales.deleteConfirmNeeded")}</p>}
                <label className="check"><input type="checkbox" name="confirm" value="1" /> {t("sales.deleteConfirm", { org: d.org })}</label>
                <button className="link-btn">{t("sales.delete")}</button>
              </form>
            )}
          </article>
        </div>
      </main>
    </>
  );
}
