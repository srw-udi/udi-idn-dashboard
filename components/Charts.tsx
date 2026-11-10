// Charts for the Action AI page, in the style of the v0.3 HTML draft (same
// classes and tokens). One series each, in --chart-1; numbers are always
// written next to the bars and every chart has the same figures in a table
// elsewhere on the page, so nothing depends on color alone.
import { fmtInt, fmtPct } from "@/lib/format";
import type { SessionPoint } from "@/lib/kpi/charts";

export type FunnelStage = { name: string; tip: string; count: string; per100: number };
export type FunnelStep = { chip: string; loss: string; big: boolean };

/**
 * The v0.3 draft's funnel: per 100 sign-ups, the lost part of each bar shaded,
 * and between stages the step rate, the people lost and the biggest drop-off.
 */
export function FunnelBars({ stages, steps, bigLabel }: { stages: FunnelStage[]; steps: FunnelStep[]; bigLabel: string }) {
  return (
    <div className="funnel">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].per100 : null;
        const lost = prev !== null ? Math.max(0, prev - s.per100) : 0;
        const step = i > 0 ? steps[i - 1] : null;
        return (
          <div key={s.name}>
            {step && (
              <div className={`f-step${step.big ? " is-big" : ""}`}>
                <span className="chip plain">{step.chip}</span>
                <span className="f-loss">{step.loss}</span>
                {step.big && <span className="flag">{bigLabel}</span>}
              </div>
            )}
            <div className="f-row">
              <div className="f-label">
                <span className="f-name" title={s.tip}>{s.name}</span>
                <span className="f-count">{s.count}</span>
              </div>
              <div className="f-bar" role="img" aria-label={`${s.name}: ${s.per100}`}>
                <span className="f-fill" style={{ width: `${s.per100}%` }} />
                {lost > 0 && <span className={`f-lost${step?.big ? " is-big" : ""}`} style={{ left: `${s.per100}%`, width: `${lost}%` }} />}
              </div>
              <div className="f-val">{s.per100}</div>
            </div>
          </div>
        );
      })}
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

