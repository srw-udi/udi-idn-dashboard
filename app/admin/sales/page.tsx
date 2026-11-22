// /admin/sales: move the "IDN-Sales Status" sheet into the database. Upload the
// .xlsx → preview (deals per tab, data checks, how each old status maps) → apply.
// Nothing is written to the deals until "Import" is pressed.
import Link from "next/link";
import { Header } from "@/components/Header";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { fmtInt } from "@/lib/format";
import { MAX_UPLOAD_MB, statusMappings } from "@/lib/sales/deals";
import { countDeals, getImport, lastApplied } from "@/lib/sales/store";
import { SalesChecks, statusName, statusOptions } from "@/app/sales/shared";
import { applySales, uploadSales } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS = ["no_db", "no_file", "too_big", "not_xlsx", "unreadable", "empty", "gone", "unmapped", "confirm"];
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export default async function SalesImportPage({ searchParams }: { searchParams: Promise<{ import?: string; err?: string }> }) {
  const user = await requireRole("admin");
  const lang = await getLang();
  const t = translator(lang);
  const { import: importId, err } = await searchParams;
  const db = hasDashboardDb();
  const [imp, existing, last] = db ? await Promise.all([importId ? getImport(importId) : null, countDeals(), lastApplied()]) : [null, 0, null];
  const pending = imp && !imp.appliedAt ? imp : null;
  const when = (d: Date) => d.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner narrow-wide">
          <article className="db-card">
            <h2 className="card-title">{t("imp.title")}</h2>
            <p className="card-sub">{t("imp.sub")}</p>
            {err && ERRORS.includes(err) && <p className="alert" role="alert">{t(`imp.err.${err}` as Key, { mb: MAX_UPLOAD_MB })}</p>}
            {!db && <p className="card-note">{t("sales.noDb")}</p>}
            <p className="card-note">
              {t("imp.now", { n: fmtInt(existing) })}
              {last?.appliedAt && <> {t("imp.last", { file: last.fileName, time: when(last.appliedAt), by: last.appliedBy ?? "" })}</>}
              {" "}<Link href="/sales">{t("imp.toSales")}</Link>
            </p>
            <form action={uploadSales} className="member-form">
              <label className="field">
                <span className="filter-label">{t("imp.file", { mb: MAX_UPLOAD_MB })}</span>
                <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required disabled={!db} />
              </label>
              <button className="btn" disabled={!db}>{t("imp.upload")}</button>
            </form>
          </article>

          {pending && (
            <form action={applySales}>
              <input type="hidden" name="import" value={pending.id} />
              <article className="db-card">
                <h2 className="card-title">{t("imp.preview", { file: pending.fileName })}</h2>
                <p className="card-sub">{t("imp.previewSub")}</p>
                <table className="db-table">
                  <thead><tr><th>{t("imp.pipeline")}</th><th>{t("imp.tab")}</th><th className="num">{t("sales.col.count")}</th></tr></thead>
                  <tbody>
                    {pending.data.pipelines.map((p) => (
                      <tr key={p.kind}>
                        <td data-label={t("imp.pipeline")}>{t(`sales.p.${p.kind}` as Key)}</td>
                        <td data-label={t("imp.tab")}>{p.sheet ?? "–"}</td>
                        <td className="num" data-label={t("sales.col.count")}>{fmtInt(p.deals.length)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>

              <article className="db-card">
                <h2 className="card-title">{t("imp.mapping")}</h2>
                <p className="card-sub">{t("imp.mappingSub")}</p>
                {err === "unmapped" && <p className="alert" role="alert">{t("imp.err.unmapped")}</p>}
                <table className="db-table">
                  <thead><tr><th>{t("imp.old")}</th><th className="num">{t("sales.col.count")}</th><th>{t("imp.new")}</th></tr></thead>
                  <tbody>
                    {statusMappings(pending.data).map((m) => (
                      <tr key={m.key}>
                        <td data-label={t("imp.old")}>{m.label || <span className="muted">{t("sales.empty")}</span>}</td>
                        <td className="num" data-label={t("sales.col.count")}>{fmtInt(m.count)}</td>
                        <td data-label={t("imp.new")}>
                          <span className="select-wrap select-sm">
                            <select name={`map:${m.key}`} defaultValue={m.suggested ?? ""} required aria-label={t("imp.new")}>
                              {!m.suggested && <option value="">{t("imp.pick")}</option>}
                              {statusOptions(t).map((s) => <option key={s.id} value={s.id}>{statusName(t, s.id)}</option>)}
                            </select>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>

              <article className="db-card">
                <h2 className="card-title">{t("sales.checks")}</h2>
                <p className="card-sub">{t("imp.checksSub")}</p>
                <SalesChecks issues={pending.data.issues} t={t} />
              </article>

              <article className="db-card">
                <h2 className="card-title">{t("imp.apply")}</h2>
                {err === "confirm" && <p className="alert" role="alert">{t("imp.err.confirm")}</p>}
                {existing > 0
                  ? <label className="check"><input type="checkbox" name="confirm" value="1" /> {t("imp.replace", { n: fmtInt(existing) })}</label>
                  : <p className="card-sub">{t("imp.first")}</p>}
                <button className="btn">{t("imp.applyBtn", { n: fmtInt(pending.data.pipelines.reduce((a, p) => a + p.deals.length, 0)) })}</button>
              </article>
            </form>
          )}
          {imp?.appliedAt && <p className="card-note">{t("imp.alreadyApplied")}</p>}
        </div>
      </main>
    </>
  );
}
