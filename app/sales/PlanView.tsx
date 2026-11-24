// /sales?view=plan — members only: set who to contact and when. Active leads,
// the ones without a date first (never contacted before the rest), each with
// its next contact date and PIC (a member) saved in place.
import Link from "next/link";
import type { Key, Lang, translator } from "@/lib/i18n";
import { fmtInt } from "@/lib/format";
import type { Outcome } from "@/lib/sales/parse";
import { PAGE_SIZE, listHref, pageItems, type ListQuery } from "@/lib/sales/list";
import { weekOf } from "@/lib/sales/week";
import type { planList } from "@/lib/sales/store";
import { scheduleLead } from "./actions";
import { picValue, statusName, statusOptions } from "./shared";

type T = ReturnType<typeof translator>;
type Plan = Awaited<ReturnType<typeof planList>>;

const CHIP: Record<Outcome, string> = { open: "chip", won: "chip st-ok", dropped: "chip st-bad", none: "chip st-warn" };

export function PlanView({ q, plan, members, today, err, t }: {
  q: ListQuery; plan: Plan; members: { email: string; name: string }[]; today: string; err?: string; t: T; lang: Lang;
}) {
  const { end } = weekOf(today);
  const pages = Math.max(1, Math.ceil(plan.total / PAGE_SIZE));
  const from = plan.total === 0 ? 0 : (q.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(q.page * PAGE_SIZE, plan.total);
  const back = "/sales" + listHref(q, {});
  const active = statusOptions(t).filter((s) => ["prospect", "contacted", "meeting", "proposal", "nurture"].includes(s.id));

  return (
    <section className="db-section">
      <article className="db-card">
        <div className="card-head"><div>
          <h2 className="card-title">{t("sales.pl.title")}</h2>
          <p className="card-sub">{t("sales.pl.sub")}</p>
        </div></div>
        {err === "schedule" && <p className="alert" role="alert">{t("sales.pl.err")}</p>}

        <form className="sales-search" role="search" method="get">
          <input type="hidden" name="view" value="plan" />
          {q.mine && <input type="hidden" name="mine" value="1" />}
          <label className="field sales-q">
            <span className="filter-label">{t("sales.search.label")}</span>
            <input type="search" name="q" defaultValue={q.q} maxLength={100} placeholder={t("sales.search.hintEditor")} />
          </label>
          <label className="field">
            <span className="filter-label">{t("sales.col.status")}</span>
            <span className="select-wrap">
              <select name="status" defaultValue={q.status}>
                <option value="">{t("sales.pl.allActive")}</option>
                {active.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </span>
          </label>
          <button className="btn btn-inline">{t("sales.search.go")}</button>
          <span className="seg seg-sm" role="group" aria-label={t("sales.w.whose")}>
            <Link href={listHref(q, { mine: false, page: 1 })} aria-current={!q.mine ? "page" : undefined}>{t("sales.w.all")}</Link>
            <Link href={listHref(q, { mine: true, page: 1 })} aria-current={q.mine ? "page" : undefined}>{t("sales.w.mine")}</Link>
          </span>
        </form>

        <p className="card-sub sales-count">
          {plan.total === 0 ? t(q.q || q.status ? "sales.noResults" : "sales.pl.empty")
            : t("sales.results", { from: fmtInt(from), to: fmtInt(to), total: fmtInt(plan.total) })}
        </p>

        {plan.leads.length > 0 && (
          <div className="table-wrap">
            <table className="db-table sales-table plan-table">
              <thead><tr>
                <th>{t("sales.col.org")}</th><th>{t("sales.col.status")}</th><th>{t("sales.col.nextSteps")}</th>
                <th>{t("sales.pl.next")}</th>
              </tr></thead>
              <tbody>
                {plan.leads.map((l) => {
                  const d = l.global.followUpOn;
                  const tag = !d ? (l.statusId === "prospect" ? "sales.pl.never" : "sales.pl.noDate") : d < today ? "sales.g.late" : d <= end ? "sales.w.thisWeek" : null;
                  return (
                    <tr key={l.id}>
                      <td className="sales-org" data-label={t("sales.col.org")}>
                        <Link href={`/sales/${l.id}`}>{l.org}</Link>
                        <span className="sales-fill">{t(`sales.p.${l.pipeline}` as Key)}{l.global.projectName && ` · ${l.global.projectName}`}</span>
                        {tag && <span className={`chip plain plan-tag${!d || d < today ? " is-warn" : ""}`}>{t(tag as Key)}</span>}
                      </td>
                      <td data-label={t("sales.col.status")}><span className={CHIP[l.status.outcome]}>{statusName(t, l.statusId)}</span></td>
                      <td className="sales-long" data-label={t("sales.col.nextSteps")}>{l.fields.nextSteps || "–"}</td>
                      <td data-label={t("sales.pl.next")}>
                        <form action={scheduleLead} className="plan-form">
                          <input type="hidden" name="id" value={l.id} />
                          <input type="hidden" name="back" value={back} />
                          <input type="date" name="followUpOn" defaultValue={d ?? ""} aria-label={t("sales.pl.date")} />
                          <span className="select-wrap select-sm">
                            <select name="pic" defaultValue={picValue(l.pic)} aria-label={t("sales.f.pic")}>
                              <option value="">{t("sales.f.picNone")}</option>
                              {members.map((m) => <option key={m.email} value={m.email}>{m.name}</option>)}
                              {l.pic && !l.pic.email && <option value={`text:${l.pic.name}`}>{l.pic.name} · {t("sales.f.picText")}</option>}
                            </select>
                          </span>
                          <button className="btn btn-inline btn-quiet">{t("sales.pl.save")}</button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <nav className="pager" aria-label={t("sales.pages")}>
            {q.page > 1 ? <Link href={listHref(q, { page: q.page - 1 })} rel="prev">‹ {t("sales.prev")}</Link> : <span className="is-off">‹ {t("sales.prev")}</span>}
            {pageItems(q.page, pages).map((p, i) => p === "…"
              ? <span key={`gap${i}`} className="gap">…</span>
              : <Link key={p} href={listHref(q, { page: p })} aria-current={p === q.page ? "page" : undefined}>{p}</Link>)}
            {q.page < pages ? <Link href={listHref(q, { page: q.page + 1 })} rel="next">{t("sales.next")} ›</Link> : <span className="is-off">{t("sales.next")} ›</span>}
          </nav>
        )}
      </article>
    </section>
  );
}
