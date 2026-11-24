// Page links and the rows-per-page choice (10 or 25) under every Sales list.
// Both live in the URL, so a link keeps the other filters.
import Link from "next/link";
import type { translator } from "@/lib/i18n";
import { PER_PAGE, listHref, pageItems, type ListQuery } from "@/lib/sales/list";

export function Pager({ q, total, t }: { q: ListQuery; total: number; t: ReturnType<typeof translator> }) {
  const pages = Math.max(1, Math.ceil(total / q.per));
  if (total <= PER_PAGE[0]) return null;   // one short page: nothing to choose
  return (
    <div className="pager-row">
      {pages > 1 ? (
        <nav className="pager" aria-label={t("sales.pages")}>
          {q.page > 1 ? <Link href={listHref(q, { page: q.page - 1 })} rel="prev">‹ {t("sales.prev")}</Link> : <span className="is-off">‹ {t("sales.prev")}</span>}
          {pageItems(q.page, pages).map((p, i) => p === "…"
            ? <span key={`gap${i}`} className="gap">…</span>
            : <Link key={p} href={listHref(q, { page: p })} aria-current={p === q.page ? "page" : undefined}>{p}</Link>)}
          {q.page < pages ? <Link href={listHref(q, { page: q.page + 1 })} rel="next">{t("sales.next")} ›</Link> : <span className="is-off">{t("sales.next")} ›</span>}
        </nav>
      ) : <span />}
      <span className="seg seg-sm" role="group" aria-label={t("sales.perPage")}>
        {PER_PAGE.map((n) => (
          <Link key={n} href={listHref(q, { per: n, page: 1 })} aria-current={q.per === n ? "page" : undefined}>{t("sales.perN", { n })}</Link>
        ))}
      </span>
    </div>
  );
}
