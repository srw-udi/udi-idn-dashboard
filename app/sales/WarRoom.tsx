"use client";
// The radar on the Sales home page and the ranking next to it (lib/sales/war.ts).
// A number on the radar is the same number in the list; pointing at one lights
// the other. The three lamps blink while something is on, and filter on a click.
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

export type WarRow = {
  id: string; org: string; href: string | null; stage: string; next: string; win: string; money: React.ReactNode;
  hot: boolean; late: string; soon: boolean; close: string; x: number; y: number; size: number;
};
type Lamp = "hot" | "late" | "soon";
type Props = { rows: WarRow[]; rings: { label: string; r: number }[]; lamps: Lamp[]; L: Record<string, string> };

const ROWS = 7, SWEEP = 6;   // seconds for one turn of the radar
const KEY = "sales-blink";
const listen = (f: () => void) => { addEventListener("storage", f); return () => removeEventListener("storage", f); };
const stored = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };

export function WarRoom({ rows, rings, lamps, L }: Props) {
  const [only, setOnly] = useState<Lamp | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const blink = useSyncExternalStore(listen, stored, () => true);
  const toggle = () => { try { localStorage.setItem(KEY, blink ? "off" : "on"); } catch {} dispatchEvent(new Event("storage")); };

  const is = (r: WarRow, l: Lamp) => !!r[l];
  const shown = rows.map((r, i) => ({ r, n: i + 1 })).filter(({ r }) => !only || is(r, only));
  const list = all ? shown : shown.slice(0, ROWS);
  const cls = (r: WarRow) => `${r.hot ? " is-hot" : ""}${r.late ? " is-behind" : ""}${at === r.id ? " is-at" : ""}`;
  const point = (id: string) => ({ onMouseEnter: () => setAt(id), onMouseLeave: () => setAt(null), onFocus: () => setAt(id), onBlur: () => setAt(null) });

  return (
    <div className={blink ? "wr" : "wr is-still"}>
      <div className="wr-lamps">
        {lamps.map((l) => {
          const n = rows.filter((r) => is(r, l)).length;
          return (
            <button key={l} type="button" className={`wr-lamp is-${l}`} data-on={n > 0 || undefined} disabled={n === 0} aria-pressed={only === l} title={L[`${l}Hint`]} onClick={() => setOnly(only === l ? null : l)}>
              <i aria-hidden /><b>{n}</b><span>{L[l]}</span>
            </button>
          );
        })}
        {only && <button type="button" className="wr-text" onClick={() => setOnly(null)}>{L.all}</button>}
        <button type="button" className="wr-text wr-blink" role="switch" aria-checked={blink} onClick={toggle}><i aria-hidden />{L.blink}</button>
      </div>

      <div className="wr-body">
        {/* the same leads, in words, are in the list */}
        <div className="wr-radar" aria-hidden>
          {rings.map((g) => <span key={g.label} className="wr-ring" style={{ inset: `${50 - g.r}%` }}><small>{g.label}</small></span>)}
          <span className="wr-sweep" />
          <span className="wr-deal">{L.deal}</span>
          {rows.map((r, i) => (
            <span key={r.id} className={`wr-dot${cls(r)}${only && !is(r, only) ? " is-dim" : ""}`} {...point(r.id)}
              style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.size}%`, "--ping": `${(((Math.atan2(r.y - 50, r.x - 50) / (2 * Math.PI)) + 1.25) % 1 * SWEEP).toFixed(2)}s` } as React.CSSProperties}>
              <i />{i + 1}
              <em>{r.org}</em>
            </span>
          ))}
        </div>

        <div className="wr-side">
          <h3>{L.title}</h3>
          <ol className="wr-list">
            {list.map(({ r, n }) => (
              <li key={r.id} className={`wr-row${cls(r)}`} {...point(r.id)}>
                <span className="wr-n">{n}</span>
                <div className="wr-who">
                  {r.href ? <Link href={r.href}>{r.org}</Link> : <b>{r.org}</b>}
                  <p>{r.stage}<span>{r.next}</span></p>
                  {(r.hot || r.late || r.close) && <p className="wr-flags">
                    {r.hot && <b className="is-hot">{L.hot}</b>}{r.late && <b className="is-behind">{r.late}</b>}{r.close && <b className={r.soon ? "is-soon" : undefined}>{r.close}</b>}
                  </p>}
                </div>
                <div className="wr-win"><b>{r.win}</b><span>{r.money}</span></div>
              </li>
            ))}
          </ol>
          {shown.length > ROWS && <button type="button" className="wr-text" onClick={() => setAll(!all)}>{all ? L.less : L.more.replace("{n}", String(shown.length - ROWS))}</button>}
        </div>
      </div>
    </div>
  );
}
