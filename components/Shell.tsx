"use client";
// The frame of every signed-in page: a sidebar on a computer; on a phone one
// line with a menu button, and the same block opens as a panel. The block is a
// native popover, so Escape and a tap outside close it.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function Shell({ brand, children, menu, ask }: { brand: React.ReactNode; children: React.ReactNode; menu: string; ask?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => { if (box.current?.matches(":popover-open")) box.current.hidePopover(); }, [path]);   // a link was followed
  return (
    <header className="shell">
      {brand}
      {ask}
      <button type="button" className="shell-open" popoverTarget="shell-menu">{menu}</button>
      <div ref={box} id="shell-menu" className="shell-menu" popover="auto">{children}</div>
    </header>
  );
}
