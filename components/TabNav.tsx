"use client";
// The tab row under the header: Action AI (live) and the draft's dummy tabs.
// Client links, so moving between tabs never reloads the page.
import Link from "next/link";
import { usePathname } from "next/navigation";

export function TabNav({ tabs, label }: { tabs: { href: string; label: string }[]; label: string }) {
  const path = usePathname();
  return (
    <nav className="filters" aria-label={label}>
      <div className="db-inner tabs-row">
        <div className="tabs">
          {tabs.map((t) => (
            <Link key={t.href} className="tab" href={t.href} aria-current={path === t.href || (t.href !== "/" && path.startsWith(`${t.href}/`)) ? "page" : undefined}>{t.label}</Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
