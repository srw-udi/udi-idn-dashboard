"use client";
// The Trend card, after the v0.3 HTML draft: three line charts side by side
// (signed up, started, completed), one series each, over the recent window of
// the chosen grain (30 days, 12 weeks or 12 months). Crosshair and tooltip on
// hover or tap; the last point is marked. Data: Launchpad per Jakarta day.
import { useState } from "react";
import { WINDOW, bucketTrend, lastPeriods, type DailyRow, type Grain, type TrendKind } from "@/lib/kpi/trend";

type Labels = {
  grains: Record<Grain, string>;
  titles: Record<Grain, Record<TrendKind, string>>;
  weekOf: string;                 // "Week of {d}"
  windowTotal: Record<Grain, string>;   // "{n} in the last 30 days"
};

const W = 400, H = 190, PAD = { l: 44, r: 16, t: 16, b: 26 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (n: number) => n.toLocaleString("en-US");
const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n)));

/** A round axis top: 1, 2, 2.5 or 5 × 10^k, at or above the data. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function TrendCharts({ rows, cutoffDay, labels }: { rows: DailyRow[]; cutoffDay: string; labels: Labels }) {
  const [grain, setGrain] = useState<Grain>("day");
  const trend = lastPeriods(bucketTrend(rows, grain, cutoffDay), WINDOW[grain]);
  return (
    <>
      <div className="trend-tools">
        <div className="seg seg-sm" role="group">
          {(["day", "week", "month"] as Grain[]).map((g) => (
            <button key={g} type="button" aria-pressed={grain === g} onClick={() => setGrain(g)}>{labels.grains[g]}</button>
          ))}
        </div>
      </div>
      <div className="trend">
        {(["join", "start", "complete"] as TrendKind[]).map((k) => (
          <div key={k}>
            <p className="panel-title">
              {labels.titles[grain][k]}
              <span className="muted"> · {labels.windowTotal[grain].replace("{n}", fmt(trend.series[k].reduce((a, b) => a + b, 0)))}</span>
            </p>
            <Line periods={trend.periods} values={trend.series[k]} grain={grain} weekOf={labels.weekOf} />
          </div>
        ))}
      </div>
    </>
  );
}

type LineProps = {
  periods: string[]; values: number[]; grain: Grain; weekOf: string;
  fmtValue?: (v: number) => string; fmtTick?: (v: number) => string; top?: number;
};

/** The learner funnel by sign-up week: one small line per stage, % of that week's sign-ups. */
export function FunnelTrend({ panels, weekOf }: { panels: { title: string; periods: string[]; values: number[] }[]; weekOf: string }) {
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const tick = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="trend funnel-trend">
      {panels.map((p) => (
        <div key={p.title}>
          <p className="panel-title">{p.title}</p>
          <Line periods={p.periods} values={p.values} grain="week" weekOf={weekOf} fmtValue={pct} fmtTick={tick}
                top={niceMax(Math.max(0.01, ...p.values))} />
        </div>
      ))}
    </div>
  );
}

function Line({ periods, values, grain, weekOf, fmtValue = fmt, fmtTick = short, top: fixedTop }: LineProps) {
  const [hover, setHover] = useState<number | null>(null);
  const n = values.length;
  if (n === 0) return null;
  const top = fixedTop ?? niceMax(Math.max(...values));
  const x = (i: number) => PAD.l + (n === 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const line = "M" + pts.join("L");
  const area = `${line}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  // x labels: about four, evenly spaced, always including the last period
  const step = Math.max(1, Math.ceil((n - 1) / 3));
  const ticks = periods.map((p, i) => ({ i, p })).filter(({ i }) => (n - 1 - i) % step === 0);
  const dm = (p: string) => `${Number(p.slice(8, 10))} ${MONTHS[Number(p.slice(5, 7)) - 1]}`;
  const label = (p: string) =>
    grain === "month" ? `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`
    : grain === "week" ? weekOf.replace("{d}", dm(p))
    : `${dm(p)} ${p.slice(0, 4)}`;
  const pick = (clientX: number, rect: DOMRect) => {
    const sx = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((sx - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const h = hover ?? n - 1;
  const tipLeft = `${(x(h) / W) * 100}%`;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
           aria-label={`${label(periods[n - 1])}: ${fmtValue(values[n - 1])}`}
           onMouseMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
           onMouseLeave={() => setHover(null)}
           onTouchStart={(e) => pick(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}>
        {[0, top / 2, top].map((v) => (
          <line key={v} x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid" />
        ))}
        <path d={area} className="area" />
        <path d={line} className={`series${grain === "day" ? " is-thin" : ""}`} />
        <line x1={x(h)} x2={x(h)} y1={PAD.t} y2={H - PAD.b} className={`cross${hover === null ? " is-idle" : ""}`} />
      </svg>
      {/* Text and dots outside the stretched SVG, so they keep their shape at any width */}
      <div className="chart-overlay">
        {[0, top / 2, top].map((v) => (
          <span key={v} className="y-tick" style={{ top: `${(y(v) / H) * 100}%` }}>{fmtTick(v)}</span>
        ))}
        {ticks.map(({ i, p }) => (
          <span key={p} className={`x-tick${i === n - 1 ? " is-last" : ""}`} style={{ left: `${(x(i) / W) * 100}%` }}>{grain === "month" ? MONTHS[Number(p.slice(5, 7)) - 1] : dm(p)}</span>
        ))}
        <span className="dot" style={{ left: tipLeft, top: `${(y(values[h]) / H) * 100}%` }} />
        <span className={`tip${x(h) > W * 0.55 ? " is-left" : ""}`} style={{ left: tipLeft, top: `${(y(values[h]) / H) * 100}%` }}>
          <b>{fmtValue(values[h])}</b> {label(periods[h])}
        </span>
      </div>
    </div>
  );
}
