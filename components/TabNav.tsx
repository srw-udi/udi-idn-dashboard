"use client";
// The tabs in the sidebar: Action AI (live) and the draft's dummy tabs.
// Client links, so moving between tabs never reloads the page.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkWait } from "./PendingLink";

export function TabNav({ tabs, label, at }: { tabs: { href: string; label: string }[]; label: string; at?: string }) {
  const path = usePathname();
  return (
    <nav className="shell-nav" aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={(at ? at === t.href : path === t.href || (t.href !== "/" && path.startsWith(`${t.href}/`))) ? "page" : undefined}>{t.label}<LinkWait /></Link>
      ))}
    </nav>
  );
}
