"use client";
// The "Blinking" switch of the two home pages; the choice stays on this device.
import { useSyncExternalStore } from "react";

const KEY = "sales-blink";
const listen = (f: () => void) => { addEventListener("storage", f); return () => removeEventListener("storage", f); };
const stored = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };

export const useBlink = () => useSyncExternalStore(listen, stored, () => true);

export function BlinkSwitch({ on, label }: { on: boolean; label: string }) {
  const toggle = () => { try { localStorage.setItem(KEY, on ? "off" : "on"); } catch {} dispatchEvent(new Event("storage")); };
  return <button type="button" className="wr-text wr-blink" role="switch" aria-checked={on} onClick={toggle}><i aria-hidden />{label}</button>;
}
