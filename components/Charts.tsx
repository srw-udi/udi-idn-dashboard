// Charts for the Action AI page, in the style of the v0.3 HTML draft (same
// classes and tokens). One series each, in --chart-1; numbers are always
// written next to the bars and every chart has the same figures in a table
// elsewhere on the page, so nothing depends on color alone.
import { fmtInt, fmtPct } from "@/lib/format";
import type { SessionPoint } from "@/lib/kpi/charts";

type Row = { label: string; total: number | null; lostNote?: string; flag?: string };

/** Horizontal funnel: bar = share of the first row, loss written between rows. */
export function FunnelBars({ rows }: { rows: Row[] }) {
  const base = rows[0]?.total || 0;
  return (
    <div className="funnel">
      {rows.map((r, i) => (
        <div key={r.label}>
          {i > 0 && r.lostNote && (
            <div className="f-step">
              <span className="f-loss">{r.lostNote}</span>
              {r.flag && <span className="flag">{r.flag}</span>}
            </div>
          )}
          <div className="f-row" title={`${r.label}: ${fmtInt(r.total)}`}>
            <div className="f-label">
              <span className="f-name">{r.label}</span>
              <span className="f-count">{fmtInt(r.total)}</span>
            </div>
            <div className="f-bar">
              <div className="f-fill" style={{ width: `${base && r.total !== null ? (r.total / base) * 100 : 0}%` }} />
            </div>
            <div className="f-val">{fmtPct(base && r.total !== null ? r.total / base : null, 0)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** People reaching each session; the label under a bar is the share kept from the previous one. */
export function SessionBars({ points, labels, keptLabel }: { points: SessionPoint[]; labels: string[]; keptLabel: (p: string) => string }) {
  const max = Math.max(1, ...points.map((p) => p.total));
  return (
    <div className="vbars" role="img" aria-label={points.map((p, i) => `${labels[i]} ${fmtInt(p.total)}`).join(", ")}>
      {points.map((p, i) => (
        <div className="vbar" key={p.key} title={`${labels[i]}: ${fmtInt(p.total)}${p.kept !== null ? ` · ${keptLabel(fmtPct(p.kept))}` : ""}`}>
          <span className="vbar-val">{fmtInt(p.total)}</span>
          <div className="vbar-track"><div className="vbar-fill" style={{ height: `${(p.total / max) * 100}%` }} /></div>
          <span className="vbar-label">{labels[i]}</span>
          <span className={`vbar-sub${p.kept !== null && p.kept < 0.9 ? " is-low" : ""}`}>{p.kept === null ? " " : fmtPct(p.kept, 0)}</span>
        </div>
      ))}
    </div>
  );
}

