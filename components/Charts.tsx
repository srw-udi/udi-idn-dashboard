// Charts for the Action AI page, in the style of the v0.3 HTML draft (same
// classes and tokens). One series each, in --chart-1; numbers are always
// written next to the bars and every chart has the same figures in a table
// elsewhere on the page, so nothing depends on color alone.
import { fmtInt, fmtPct } from "@/lib/format";
import type { SessionPoint } from "@/lib/kpi/charts";

export type FunnelStage = { name: string; tip: string; count: string; per100: number };
export type FunnelStep = { chip: string; loss: string; big: boolean };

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

