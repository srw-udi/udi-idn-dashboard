// /admin/sales: move the "IDN-Sales Status" sheet into the database. Upload the
// .xlsx → preview (deals per tab, data checks, how each old status maps) → apply.
// Nothing is written to the deals until "Import" is pressed.
import Link from "next/link";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { hasDashboardDb, listMembers, requireRole } from "@/lib/session";
import { fmtInt } from "@/lib/format";
import { MAX_UPLOAD_MB, planImport, statusMappings } from "@/lib/sales/deals";
import { countDeals, getImport, isGlobalImport, lastApplied, poolForGlobal, poolUpdate } from "@/lib/sales/store";
import { planGlobalImport } from "@/lib/sales/global";
import { SalesChecks, statusName, statusOptions } from "@/app/sales/shared";
import { applyGlobal, applySales, uploadGlobal, uploadSales } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS = ["no_db", "no_file", "too_big", "not_xlsx", "unreadable", "empty", "gone", "unmapped", "global_empty", "confirm_global"];
const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export default async function SalesImportPage({ searchParams }: { searchParams: Promise<{ import?: string; err?: string }> }) {
  const user = await requireRole("admin");
  const lang = await getLang();
  const t = translator(lang);
  const { import: importId, err } = await searchParams;
  const db = hasDashboardDb();
  const [imp, existing, last] = db ? await Promise.all([importId ? getImport(importId) : null, countDeals(), lastApplied()]) : [null, 0, null];
  const open = imp && !imp.appliedAt ? imp : null;
  const pending = open && !isGlobalImport(open.data) ? open : null;
  const pendingGlobal = open && isGlobalImport(open.data) ? { id: open.id, fileName: open.fileName, plan: planGlobalImport(open.data.rows, await poolForGlobal()) } : null;
  // what the import would do, with the suggested statuses (the menus below can still change them)
  const plan = pending && existing > 0
    ? await poolUpdate(planImport(pending.data, Object.fromEntries(statusMappings(pending.data).map((m) => [m.key, m.suggested ?? "prospect"])), (await listMembers()).map((m) => m.email)).rows)
    : null;
  const changed = plan?.updates.filter((u) => u.fields.length).length ?? 0;
  const when = (d: Date) => d.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main fresh">
        <div className="db-inner narrow-wide">
          <Hero title={t("imp.title")} sub={<p className="mast-lead">{t("imp.sub")}</p>} back={{ href: "/admin", label: t("admin.title") }} />
          <article className="db-card">
            <h2 className="card-title">{t("imp.step1")} · {t("imp.title")}</h2>
            {existing > 0 && <p className="alert" role="note">{t("imp.reimportWarn", { n: fmtInt(existing) })}</p>}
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

          <article className="db-card">
            <h2 className="card-title">{t("imp.step2")} · {t("imp.g.title")}</h2>
            <p className="card-sub">{t("imp.g.sub")}</p>
            {db && existing === 0 && <p className="card-note">{t("imp.g.poolFirst")}</p>}
            <form action={uploadGlobal} className="member-form">
              <label className="field">
                <span className="filter-label">{t("imp.file", { mb: MAX_UPLOAD_MB })}</span>
                <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required disabled={!db} />
              </label>
              <button className="btn" disabled={!db}>{t("imp.upload")}</button>
            </form>
          </article>

          {pendingGlobal && (
            <form action={applyGlobal}>
              <input type="hidden" name="import" value={pendingGlobal.id} />
              <article className="db-card">
                <h2 className="card-title">{t("imp.preview", { file: pendingGlobal.fileName })}</h2>
                <ul className="g-facts">
                  <li>{t("imp.g.matched", { n: fmtInt(pendingGlobal.plan.updates.length) })}</li>
                  <li>{t("imp.g.second", { n: fmtInt(pendingGlobal.plan.creates.filter((c) => c.reason === "second_project").length) })}</li>
                  <li className={pendingGlobal.plan.creates.some((c) => c.reason === "not_in_pool") ? "is-warn" : undefined}>
                    {t("imp.g.notInPool", { n: fmtInt(pendingGlobal.plan.creates.filter((c) => c.reason === "not_in_pool").length) })}
                  </li>
                </ul>
                {pendingGlobal.plan.creates.some((c) => c.reason === "not_in_pool") && (
                  <p className="card-note">{t("imp.g.notInPoolList", { names: pendingGlobal.plan.creates.filter((c) => c.reason === "not_in_pool").map((c) => `${c.org} (${t("imp.g.row")} ${c.sheetRow})`).join(", ") })}</p>
                )}
              </article>
              {pendingGlobal.plan.statusChanges.length > 0 && (
                <article className="db-card">
                  <h2 className="card-title">{t("imp.g.changes")}</h2>
                  <p className="card-sub">{t("imp.g.changesSub")}</p>
                  <table className="db-table">
                    <thead><tr><th>{t("imp.g.from")}</th><th>{t("imp.g.to")}</th><th className="num">{t("sales.col.count")}</th></tr></thead>
                    <tbody>
                      {pendingGlobal.plan.statusChanges.map((c) => (
                        <tr key={`${c.from}>${c.to}`}>
                          <td data-label={t("imp.g.from")}>{statusName(t, c.from)}</td>
                          <td data-label={t("imp.g.to")}>{statusName(t, c.to)}</td>
                          <td className="num" data-label={t("sales.col.count")}>{fmtInt(c.n)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </article>
              )}
              <article className="db-card">
                <h2 className="card-title">{t("imp.apply")}</h2>
                {err === "confirm_global" && <p className="alert" role="alert">{t("imp.err.confirm_global")}</p>}
                {pendingGlobal.plan.statusChanges.length > 0 && (
                  <label className="check"><input type="checkbox" name="confirm" value="1" /> {t("imp.g.confirm", { n: fmtInt(pendingGlobal.plan.statusChanges.reduce((a, c) => a + c.n, 0)) })}</label>
                )}
                <button className="btn">{t("imp.g.applyBtn", { n: fmtInt(pendingGlobal.plan.updates.length + pendingGlobal.plan.creates.length) })}</button>
              </article>
            </form>
          )}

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
                {plan ? <>
                  <ul className="g-facts">
                    <li>{t("imp.plan.changed", { n: fmtInt(changed) })}</li>
                    <li>{t("imp.plan.same", { n: fmtInt(plan.updates.length - changed) })}</li>
                    <li>{t("imp.plan.added", { n: fmtInt(plan.added.length) })}</li>
                    {plan.absent.length > 0 && <li>{t("imp.plan.absent", { n: fmtInt(plan.absent.length) })}</li>}
                  </ul>
                  <p className="card-note">{t("imp.plan.rule")} {t("imp.plan.map")}</p>
                </> : <p className="card-sub">{t("imp.first")}</p>}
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
