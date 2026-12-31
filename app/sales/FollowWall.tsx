"use client";
// Every account to follow up on the Non-Sales home page, one name each, in a lane
// per date. Lamps and people filter; pressing a name fills in its PIC and date
// and then opens the next one that misses either.
import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { assignLead } from "./actions";
import { BlinkSwitch, useBlink } from "./Blink";

export type WallItem = { id: string; org: string; pic: string; picValue: string; dot: React.ReactNode; date: string; days: string; info: string };
export type Lane = { id: string; title: string; items: WallItem[] };
type Lamp = "late" | "today" | "nopic" | "nodate";
type Props = { lanes: Lane[]; people: { name: string; label: React.ReactNode; n: number }[]; members: { email: string; name: string }[]; editor: boolean; L: Record<string, string> };

const LAMPS: Lamp[] = ["late", "today", "nopic", "nodate"];
const FIRST = 20;   // names in a lane before "more"

export function FollowWall({ lanes, people, members, editor, L }: Props) {
  const [only, setOnly] = useState<Lamp | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState<string[]>([]);
  const [state, setState] = useState<{ saved?: string; failed?: boolean }>({});
  const [busy, start] = useTransition();
  const blink = useBlink();

  const is = (lane: string, i: WallItem, l: Lamp) => l === "late" ? lane === "overdue" : l === "today" ? lane === "today" : l === "nopic" ? !i.pic : !i.date;
  const count = (l: Lamp) => lanes.reduce((a, g) => a + g.items.filter((i) => is(g.id, i, l)).length, 0);
  const shown = lanes.map((g) => ({ ...g, items: g.items.filter((i) => (!only || is(g.id, i, only)) && (who === null || i.pic === who)) })).filter((g) => g.items.length);
  const press = (id: string) => { setOpen(open === id ? null : id); setState({}); };

  const save = (item: WallItem, fd: FormData) => {
    const order = shown.flatMap((g) => g.items.map((i, n) => ({ i, lane: g.id, far: n >= FIRST })));
    const after = order.slice(order.findIndex((o) => o.i.id === item.id) + 1).find((o) => !o.i.pic || !o.i.date);
    start(async () => {
      const ok = await assignLead(fd).catch(() => false);
      start(() => {
        if (!ok) return setState({ failed: true });
        setState({ saved: item.org });
        setOpen(after?.i.id ?? null);
        if (after?.far) setMore((m) => [...m, after.lane]);
      });
    });
  };

  return (
    <div className={blink ? "wr" : "wr is-still"}>
      <div className="wr-lamps">
        {LAMPS.map((l) => (
          <button key={l} type="button" className={`wr-lamp is-${l}`} data-on={count(l) > 0 || undefined} disabled={count(l) === 0 && only !== l} aria-pressed={only === l} onClick={() => setOnly(only === l ? null : l)}>
            <i aria-hidden /><b>{count(l)}</b><span>{L[l]}</span>
          </button>
        ))}
        <BlinkSwitch on={blink} label={L.blink} />
      </div>
      {people.length > 0 && <div className="fw-people" role="group" aria-label={L.who}>
        <span>{L.who}</span>
        {people.map((p) => <button key={p.name} type="button" aria-pressed={who === p.name} onClick={() => setWho(who === p.name ? null : p.name)}>{p.label}<b>{p.n}</b></button>)}
        {(only || who !== null) && <button type="button" className="wr-text" onClick={() => { setOnly(null); setWho(null); }}>{L.all}</button>}
      </div>}
      {editor && <p className="fw-hint" role="status">{state.saved ? L.saved.replace("{org}", state.saved) : L.hint}</p>}

      {shown.length === 0 && <p className="fw-hint">{L.none}</p>}
      {shown.map((g) => {
        const all = more.includes(g.id) || g.items.length <= FIRST + 3;
        const items = all ? g.items : g.items.slice(0, FIRST);
        return (
          <section key={g.id} className={`fw-lane is-${g.id}`}>
            <h3>{g.title}<b>{g.items.length}</b></h3>
            <div>
              <ul>{items.map((i) => {
                const body = <>{i.dot}<span>{i.org}</span>{i.days && <small>{i.days}</small>}</>;
                return <Fragment key={i.id}><li>{editor
                  ? <button type="button" className="fw-name" title={i.info} aria-expanded={open === i.id} onClick={() => press(i.id)}>{body}</button>
                  : <span className="fw-name" title={i.info}>{body}</span>}</li>
                  {editor && open === i.id && <li className="is-form">
                  <form className="fw-fill" onSubmit={(e) => { e.preventDefault(); save(i, new FormData(e.currentTarget)); }}>
                    <input type="hidden" name="id" value={i.id} />
                    <p><Link href={`/sales/${i.id}`}>{i.org}</Link><span>{i.info}</span></p>
                    <label>{L.pic}<select name="pic" defaultValue={i.picValue} autoFocus>
                      <option value="">{L.picNone}</option>
                      {members.map((m) => <option key={m.email} value={m.email}>{m.name}</option>)}
                      {i.picValue.startsWith("text:") && <option value={i.picValue}>{i.pic}</option>}
                    </select></label>
                    <label>{L.date}<input type="date" name="followUpOn" defaultValue={i.date} /></label>
                    <button className="btn btn-inline" disabled={busy}>{busy ? L.saving : L.save}</button>
                    <button type="button" className="wr-text" onClick={() => setOpen(null)}>{L.close}</button>
                    {state.failed && <p className="fw-err" role="alert">{L.err}</p>}
                  </form>
                  </li>}</Fragment>;
              })}
              {!all && <li><button type="button" className="wr-text" onClick={() => setMore([...more, g.id])}>{L.more.replace("{n}", String(g.items.length - FIRST))}</button></li>}</ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}
