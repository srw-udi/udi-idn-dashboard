"use client";
// Several versions of one block (all learners, one campaign, …), one shown at a
// time. All are already in the page, so changing is instant and a half-filled
// form in another version stays as it was.
import { useId, useState } from "react";

export type SwitchItem = { id: string; label: string; count?: number; node: React.ReactNode };

export function Switch({ items, label, className }: { items: SwitchItem[]; label: string; className?: string }) {
  const [on, setOn] = useState(items[0]?.id);
  const base = useId();
  const shown = items.some((i) => i.id === on) ? on : items[0]?.id;
  return (
    <div className={className}>
      {items.length > 1 && (
        <div className="sw" role="group" aria-label={label}>
          {items.map((i) => (
            <button key={i.id} type="button" aria-pressed={i.id === shown} aria-controls={`${base}-${i.id}`} onClick={() => setOn(i.id)}>
              {i.label}{i.count !== undefined && <span>{i.count}</span>}
            </button>
          ))}
        </div>
      )}
      {items.map((i) => <div key={i.id} id={`${base}-${i.id}`} hidden={i.id !== shown}>{i.node}</div>)}
    </div>
  );
}
