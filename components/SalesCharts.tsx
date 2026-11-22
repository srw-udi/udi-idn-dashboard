// Charts for the Sales tab: the dashboard's version of the sheet's "Clients by
// Status" and "Clients by Type" charts and its Weekly Update. Server-rendered
// HTML, no client script. Every bar has its number written next to it and a
// hover title; status colors (in progress / won / dropped) come with a legend
// or the status name, so nothing depends on color alone. Colors: --sales-*
// tokens in app/globals.css (checked with the dataviz palette validator).
import { fmtInt, fmtPct } from "@/lib/format";
import type { WeekRow } from "@/lib/sales/charts";

export type Tone = "open" | "won" | "dropped" | "series";
export type HBar = { label: string; count: number; tone: Tone; href?: string; chip?: string };

/** Horizontal bars: label, bar (share of the largest), count and share of the total. */
export function HBars({ rows, total, emptyLabel, more }: { rows: HBar[]; total: number; emptyLabel: string; more?: { label: string; count: number } }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const line = (r: HBar, key: string) => {
    const name = r.label ? (r.chip ? <span className={r.chip}>{r.label}</span> : r.label) : <span className="muted">{emptyLabel}</span>;
    const body = (
      <>
        <span className="hb-label">{name}</span>
        <span className="hb-track"><span className={`hb-fill t-${r.tone}`} style={{ width: `${Math.max((r.count / max) * 100, 1.5)}%` }} /></span>
        <span className="hb-val">{fmtInt(r.count)} <span className="muted">{fmtPct(total ? r.count / total : 0, 0)}</span></span>
      </>
    );
    const title = `${r.label || emptyLabel}: ${fmtInt(r.count)} (${fmtPct(total ? r.count / total : 0, 0)})`;
    return r.href
      ? <a key={key} className="hb-row" href={r.href} title={title}>{body}</a>
      : <div key={key} className="hb-row" title={title}>{body}</div>;
  };
  return (
    <div className="hbars">
      {rows.map((r, i) => line(r, `${r.label}-${i}`))}
      {more && more.count > 0 && <div className="hb-row hb-more"><span className="hb-label muted">{more.label}</span><span /><span className="hb-val">{fmtInt(more.count)}</span></div>}
    </div>
  );
}

/** Deals per "Leads on" week, stacked by outcome (won at the base); the total above, the won share below. */
export function WeeklyBars({ rows, legend, emptyLabel, wonShare }: {
  rows: WeekRow[];
  legend: { won: string; open: string; dropped: string };
  emptyLabel: string;
  wonShare: (p: string) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  const parts: (keyof typeof legend)[] = ["won", "open", "dropped"];   // bottom to top
  return (
    <>
      <ul className="legend" aria-hidden="true">
        {parts.map((p) => <li key={p}><span className={`sw t-${p}`} />{legend[p]}</li>)}
      </ul>
      <div className="table-wrap">
        <div className="vbars wbars" style={{ minWidth: `${rows.length * 60}px` }}>
          {rows.map((r) => {
            const name = r.label || emptyLabel;
            const shown = parts.filter((p) => r[p] > 0);
            return (
              <div className="vbar" key={name}
                   title={`${name}: ${fmtInt(r.total)} · ${parts.map((p) => `${legend[p]} ${fmtInt(r[p])}`).join(" · ")}`}>
                <span className="vbar-val">{fmtInt(r.total)}</span>
                <div className="vbar-track" role="img" aria-label={`${name}: ${parts.map((p) => `${legend[p]} ${r[p]}`).join(", ")}`}>
                  <div className="w-stack" style={{ height: `${(r.total / max) * 100}%` }}>
                    {[...shown].reverse().map((p, i) => (
                      <span key={p} className={`w-seg t-${p}${i === 0 ? " is-top" : ""}`} style={{ flexGrow: r[p] }} />
                    ))}
                  </div>
                </div>
                <span className="vbar-label">{name}</span>
                <span className="vbar-sub">{wonShare(fmtPct(r.total ? r.won / r.total : 0, 0))}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
