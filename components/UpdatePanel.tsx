"use client";
// "Add update" from any Sales screen: one panel for the page, opened by a button
// on the row, so a follow-up is logged without opening the account. On a phone
// it comes up from the bottom. Saving clears the reminder and sets the next one.
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { saveUpdate, type UpdateState } from "@/app/sales/actions";
import { planDay } from "@/lib/sales/week";

export type UpdateLead = { id: string; org: string; nextStep: string; followUpOn: string | null; winRate: number | null };
type Props = {
  children: React.ReactNode;
  today: string;
  weekends: boolean;
  quick: { day: string; label: string; hint: string }[];
  channels: { id: string; label: string }[];
  locale: string;
  L: Record<string, string>;
};

const Open = createContext<(l: UpdateLead) => void>(() => {});

export function UpdateButton({ lead, label, className }: { lead: UpdateLead; label: string; className: string }) {
  const open = useContext(Open);
  return <button type="button" className={className} onClick={() => open(lead)} aria-haspopup="dialog">{label}<span className="sx-hide"> {lead.org}</span></button>;
}

export function UpdateProvider({ children, today, weekends, quick, channels, locale, L }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [lead, setLead] = useState<UpdateLead | null>(null);
  const [day, setDay] = useState("");
  const [state, setState] = useState<UpdateState | "lost" | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, start] = useTransition();
  const long = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(locale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

  const open = (l: UpdateLead) => {
    setLead(l); setState(null); setSaved("");
    setDay(l.followUpOn && l.followUpOn > today ? l.followUpOn : "");
    box.current?.showModal();
  };
  useEffect(() => { if (!saved) return; const id = setTimeout(() => setSaved(""), 8000); return () => clearTimeout(id); }, [saved]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      try {
        const r = await saveUpdate(fd);
        setState(r);
        if (r.ok) { box.current?.close(); setSaved(r.nextOn ? L.saved.replace("{date}", long(r.nextOn)) : L.savedNone); }
      } catch { setState("lost"); }   // what was typed stays in the form
    });
  };
  const bad = (f: "text" | "nextOn" | "winRate") => !!state && state !== "lost" && !state.ok && state.errors.includes(f);
  const problem = state === "lost" ? L.lost : state && !state.ok && state.reason ? L[state.reason] : "";

  return (
    <Open.Provider value={open}>
      {children}
      <p className={saved ? "sx-toast is-on" : "sx-toast"} role="status">{saved}</p>
      <dialog ref={box} className="sx-panel" aria-labelledby="sx-panel-title" onClick={(e) => { if (e.target === box.current && !busy) box.current.close(); }}>
        {lead && (
          <form onSubmit={submit} key={lead.id}>
            <input type="hidden" name="id" value={lead.id} />
            <header>
              <div><h2 id="sx-panel-title">{L.title}</h2><p>{lead.org}</p></div>
              <button type="button" className="sx-x" onClick={() => box.current?.close()} aria-label={L.close}>×</button>
            </header>
            {problem && <p className="alert" role="alert">{problem}</p>}
            <label className="sx-f"><span>{L.text}</span>
              <textarea name="text" rows={3} maxLength={1000} required autoFocus aria-invalid={bad("text") || undefined} />
              {bad("text") && <em>{L.errText}</em>}</label>
            <fieldset className="sx-ch"><legend>{L.channel}</legend>
              {channels.map((c) => <label key={c.id}><input type="radio" name="channel" value={c.id} /><span>{c.label}</span></label>)}</fieldset>
            <label className="sx-f"><span>{L.next}</span><textarea name="nextStep" rows={2} maxLength={1000} defaultValue={lead.nextStep} /></label>
            <div className="sx-f"><label htmlFor="sx-next-on">{L.date}</label>
              <input id="sx-next-on" type="date" name="nextOn" min={today} value={day} onChange={(e) => setDay(e.target.value)}
                onBlur={() => day && setDay(planDay(day, weekends))} aria-invalid={bad("nextOn") || undefined} />
              <div className="sx-quick">{quick.map((k) => <button key={k.day} type="button" title={k.hint} aria-pressed={day === k.day} onClick={() => setDay(k.day)}>{k.label}</button>)}</div>
              {bad("nextOn") ? <em>{L.errDate}</em> : !day && <small>{L.noDate}</small>}</div>
            <label className="sx-f"><span>{L.win}</span>
              <span className="sx-pct"><input name="winRate" inputMode="numeric" maxLength={4} defaultValue={lead.winRate ?? ""} aria-invalid={bad("winRate") || undefined} />%</span>
              {bad("winRate") && <em>{L.errWin}</em>}</label>
            <button className="btn sx-save" disabled={busy} aria-busy={busy}>{busy ? L.saving : L.save}</button>
          </form>
        )}
      </dialog>
    </Open.Provider>
  );
}
