"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ALL_ACCOUNTS, calendarScopeHref, validCalendarMonth } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import styles from "./JournalCalendar.module.css";

const tabs = [
  ["/journal", "Calendar"],
  ["/journal/trades", "Trades"],
  ["/journal/analytics", "Analytics"],
  ["/journal/review", "Trade Review"],
  ["/weekly-review", "Weekly Review"],
];

function Navigation({ month, account }: { month: string; account: string }) {
  const pathname = usePathname();
  const activeMonth = month || (pathname === "/journal" ? marketDateKey(new Date()).slice(0, 7) : "");
  return (
    <nav className={styles.navigation} aria-label="Journal sections">
      <div className={styles.tabs}>
        {tabs.map(([href, label]) => (
          <Link key={href} href={href === "/journal" || href === "/journal/trades" ? calendarScopeHref(href, activeMonth, account) : href}
            aria-current={pathname === href ? "page" : undefined}>{label}</Link>
        ))}
      </div>
      <Link href="/journal/import" className={styles.importButton} aria-current={pathname === "/journal/import" ? "page" : undefined}>Import Trades</Link>
    </nav>
  );
}

function ScopedNavigation() {
  const params = useSearchParams();
  const rawMonth = params.get("month");
  return <Navigation month={validCalendarMonth(rawMonth) ? rawMonth : ""} account={params.get("account") || ALL_ACCOUNTS} />;
}

export function JournalNavigation() {
  return <Suspense fallback={<div className={styles.navigationPlaceholder} />}><ScopedNavigation /></Suspense>;
}
