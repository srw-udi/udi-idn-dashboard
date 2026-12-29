"use client";
// The dashboard chat: a button in the sidebar (on a phone, in the top line),
// a drawer on the right that asks /api/chat about the dashboard's data, answers
// streamed and shown as Markdown (lib/ai/markdown.ts, React elements only), and
// what each answer and the person's use cost in rupiah, against their daily
// limit (admins have none). The person's newest 5 chats are kept on the server
// (History); the open one is also kept in this tab (sessionStorage).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseInline, parseMarkdown } from "@/lib/ai/markdown";

export type ChatStrings = {
  open: string; hello: string; close: string; title: string; sub: string; newChat: string; placeholder: string; send: string; stop: string;
  thinking: string; suggestions: string[]; error: string; off: string; you: string;
  costAnswer: string; costNoPrice: string; spend: string; spendNoRate: string; spendUnpriced: string; stopped: string;
  history: string; historyNote: string; privacy: string; historyEmpty: string; del: string; back: string;
  capLine: string; capAdmin: string; capReached: string; capNoRate: string;
};

type Msg = { role: "user" | "assistant"; content: string; costIdr?: number | null; tokens?: number | null; error?: boolean; stopped?: boolean };
type Spend = { todayIdr: number | null; monthIdr: number | null; unpriced: boolean; rateSet: boolean };
type Cap = { idr: number | null; admin: boolean; allowed: boolean; remainingIdr: number | null; noRate?: boolean };
type Thread = { id: string; title: string; updatedAt: string };
type Saved = { threadId: string | null; msgs: Msg[] };

const KEY = "idn-ai-chat-v2";
const rp = (n: number) => "Rp" + n.toLocaleString("id-ID");
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

function Inline({ text }: { text: string }) {
  return <>{parseInline(text).map((p, i) => p.t === "b" ? <strong key={i}>{p.v}</strong> : p.t === "i" ? <em key={i}>{p.v}</em> : p.t === "code" ? <code key={i}>{p.v}</code> : <span key={i}>{p.v}</span>)}</>;
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {parseMarkdown(text).map((b, i) => {
        if (b.type === "h") return b.level <= 2 ? <h4 key={i}><Inline text={b.text} /></h4> : <h5 key={i}><Inline text={b.text} /></h5>;
        if (b.type === "p") return <p key={i}>{b.text.split("\n").map((l, j) => <span key={j}>{j > 0 && <br />}<Inline text={l} /></span>)}</p>;
        if (b.type === "ul") return <ul key={i}>{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
        if (b.type === "ol") return <ol key={i}>{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
        if (b.type === "code") return <pre key={i}><code>{b.text}</code></pre>;
        const [head, ...rows] = b.rows;
        return (
          <div className="md-table" key={i}>
            <table>
              {head && <thead><tr>{head.map((c, j) => <th key={j}><Inline text={c} /></th>)}</tr></thead>}
              <tbody>{rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Inline text={c} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

export function AiChat({ lang, keep, s }: { lang: string; keep: number; s: ChatStrings }) {
  const [open, setOpen] = useState(false);
  // The panel starts closed, so the saved conversation is not in the first render (no hydration mismatch).
  const [saved] = useState<Saved>(() => {
    try { return typeof window === "undefined" ? { threadId: null, msgs: [] } : (JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Saved) ?? { threadId: null, msgs: [] }; } catch { return { threadId: null, msgs: [] }; }
  });
  const [msgs, setMsgs] = useState<Msg[]>(saved.msgs);
  const [threadId, setThreadId] = useState<string | null>(saved.threadId);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [cap, setCap] = useState<Cap | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [spend, setSpend] = useState<Spend | null>(null);
  const [on, setOn] = useState(true);
  const abort = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ threadId, msgs: msgs.slice(-30) })); } catch { /* private mode */ }
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [msgs, threadId]);
  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    fetch("/api/chat").then((r) => r.json()).then((j) => { setOn(j.on !== false); if (j.spend) setSpend(j.spend); if (j.cap) setCap(j.cap); if (j.threads) setThreads(j.threads); }).catch(() => {});
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history: Msg[] = [...msgs.filter((m) => !m.error), { role: "user", content: q }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    const ctl = new AbortController();
    abort.current = ctl;
    const patch = (f: (m: Msg) => Msg) => setMsgs((all) => [...all.slice(0, -1), f(all[all.length - 1])]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
        body: JSON.stringify({ lang, threadId, messages: history.map(({ role, content }) => ({ role, content })) }),
      });
      if (res.status === 429) {
        const j = await res.json().catch(() => null);
        if (j?.cap) setCap(j.cap);
        if (j?.spend) setSpend(j.spend);
        throw new Error("cap");
      }
      if (!res.ok || !res.body) throw new Error(res.status === 503 ? "off" : "failed");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue;
          const ev = JSON.parse(l);
          if (ev.d) patch((m) => ({ ...m, content: m.content + ev.d }));
          if (ev.error) throw new Error(ev.error);
          if (ev.done) {
            const tok = ev.tokens ? ev.tokens.prompt + ev.tokens.completion : null;
            patch((m) => ({ ...m, costIdr: ev.costIdr, tokens: tok, stopped: ev.finish === "length" }));
            if (ev.spend) setSpend(ev.spend);
            if (ev.cap) setCap(ev.cap);
            if (ev.threads) setThreads(ev.threads);
            if (ev.threadId) setThreadId(ev.threadId);
          }
        }
      }
    } catch (e) {
      if (ctl.signal.aborted) patch((m) => ({ ...m, stopped: true }));
      else if ((e as Error).message === "cap") setMsgs((all) => all.slice(0, -2));   // not asked: the limit is reached
      else { if ((e as Error).message === "off") setOn(false); patch((m) => ({ ...m, error: true })); }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  function newChat() { abort.current?.abort(); setMsgs([]); setThreadId(null); setShowHistory(false); }
  async function openThread(id: string) {
    const j = await fetch(`/api/chat?thread=${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => null);
    if (j?.messages) { setMsgs(j.messages); setThreadId(id); setShowHistory(false); }
  }
  async function removeThread(id: string) {
    const j = await fetch(`/api/chat?thread=${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => r.json()).catch(() => null);
    if (j?.threads) setThreads(j.threads);
    if (id === threadId) { setMsgs([]); setThreadId(null); }
  }
  const blocked = cap !== null && !cap.allowed;
  const capLine = !cap ? null : cap.admin ? s.capAdmin : cap.idr === null ? null : cap.noRate ? s.capNoRate
    : fill(s.capLine, { cap: rp(cap.idr), left: rp(cap.remainingIdr ?? 0) });
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

  const spendLine = spend
    ? !spend.rateSet ? s.spendNoRate
    : fill(s.spend, { today: rp(spend.todayIdr ?? 0), month: rp(spend.monthIdr ?? 0) }) + (spend.unpriced ? " " + s.spendUnpriced : "")
    : null;

  return (
    <>
      <button type="button" className="ask" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M11 2l2.3 6.2L19.5 10.500l-6.200 2.300L11 19l-2.300-6.200L2.500 10.500l6.200-2.300z" /><path d="M19 15.500l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z" /></svg>
        <span>{s.open}</span>
      </button>
      {open && createPortal(
        <section className="chat-panel" role="dialog" aria-label={s.title}>
          <header className="chat-head">
            <h2>{s.title}</h2>
            <div className="chat-head-btns">
              <button type="button" className="chat-link" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>{showHistory ? s.back : `${s.history} (${threads.length}/${keep})`}</button>
              {msgs.length > 0 && !showHistory && <button type="button" className="chat-link" onClick={newChat}>{s.newChat}</button>}
              <button type="button" className="chat-x" onClick={() => setOpen(false)} aria-label={s.close}>×</button>
            </div>
          </header>
          {showHistory ? (
            <div className="chat-list chat-history">
              <p className="chat-note">{s.historyNote}</p>
              <p className="chat-note">{s.privacy}</p>
              {threads.length === 0 ? <p className="chat-note">{s.historyEmpty}</p> : (
                <ul>
                  {threads.map((th) => (
                    <li key={th.id} className={th.id === threadId ? "is-open" : undefined}>
                      <button type="button" className="chat-thread" onClick={() => openThread(th.id)}>
                        <span className="chat-thread-title">{th.title}</span>
                        <span className="chat-note">{when(th.updatedAt)}</span>
                      </button>
                      <button type="button" className="chat-x chat-del" onClick={() => removeThread(th.id)} aria-label={`${s.del}: ${th.title}`} title={s.del}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
          <div className="chat-list" ref={list} aria-live="polite">
            {msgs.length === 0 && (
              <div className="chat-empty">
                <h3>{s.hello}</h3>
                <p>{s.sub}</p>
                {!on && <p className="chat-error">{s.off}</p>}
                {s.suggestions.map((q) => <button key={q} type="button" className="chat-suggest" onClick={() => ask(q)} disabled={!on || blocked}>{q}</button>)}
                <p className="chat-note">{s.privacy}</p>
              </div>
            )}
            {msgs.map((m, i) => m.role === "user" ? (
              <div key={i} className="chat-msg chat-user"><span className="sr-only">{s.you}: </span>{m.content}</div>
            ) : (
              <div key={i} className="chat-msg chat-ai">
                {m.content ? <Markdown text={m.content} /> : !m.error && <p className="chat-thinking"><span className="spinner" aria-hidden="true" /> {s.thinking}</p>}
                {m.error && <p className="chat-error">{on ? s.error : s.off}</p>}
                {m.stopped && <p className="chat-note">{s.stopped}</p>}
                {m.content && !busy || i < msgs.length - 1 ? (
                  m.costIdr != null ? <p className="chat-note">{fill(s.costAnswer, { idr: rp(m.costIdr), tokens: (m.tokens ?? 0).toLocaleString("id-ID") })}</p>
                  : m.tokens != null ? <p className="chat-note">{fill(s.costNoPrice, { tokens: m.tokens.toLocaleString("id-ID") })}</p> : null
                ) : null}
              </div>
            ))}
            {blocked && cap?.idr != null && <p className="chat-error">{fill(s.capReached, { cap: rp(cap.idr) })}</p>}
          </div>
          )}
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
            <textarea ref={box} value={input} onChange={(e) => setInput(e.target.value)} placeholder={s.placeholder} rows={2} disabled={!on || blocked}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(input); } }} aria-label={s.placeholder} />
            {busy
              ? <button type="button" className="btn btn-inline btn-quiet chat-send" onClick={() => abort.current?.abort()}>{s.stop}</button>
              : <button type="submit" className="btn btn-inline chat-send" disabled={!input.trim() || !on || blocked}>{s.send}</button>}
          </form>
          {(spendLine || capLine) && <p className="chat-spend">{[spendLine, capLine].filter(Boolean).join(" · ")}</p>}
        </section>, document.body)}
    </>
  );
}
