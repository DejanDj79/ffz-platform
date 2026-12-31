"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import styles from "./AppShell.module.css";
import { EconomicCalendarAlert } from "@/components/economic-calendar/EconomicCalendarAlert";

type AuthUser = {
  id: string;
  email: string;
  displayName: string | null;
  role: "USER" | "CREATOR";
  plan: "FREE" | "PRO";
  access: "FREE" | "PRO" | "FOUNDER" | "CREATOR";
};

type NavChild = {
  href: string;
  label: string;
};

type NavItem = {
  href: string;
  label: string;
  icon: string;
  section: "workspace" | "tracking" | "creator";
  children?: NavChild[];
};

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", section: "workspace" },
  { href: "/trading-desk", label: "Trading Desk", icon: "desk", section: "workspace" },
  { href: "/economic-calendar", label: "Economic Calendar", icon: "calendar", section: "workspace" },
  {
    href: "/tools/risk-calculator",
    label: "Risk Calculator",
    icon: "calc",
    section: "workspace",
    children: [
      { href: "/tools/risk-calculator", label: "Calculator" },
      { href: "/tools/trading-guardrails", label: "Trading Guardrails" },
    ],
  },
  {
    href: "/challenges",
    label: "Challenge / Funded",
    icon: "flag",
    section: "workspace",
  },
  {
    href: "/journal",
    label: "Journal",
    icon: "journal",
    section: "tracking",
    children: [
      { href: "/journal", label: "Calendar" },
      { href: "/journal/trades", label: "Trades" },
      { href: "/journal/review", label: "Trade Review" },
      { href: "/journal/import", label: "CSV Import" },
      { href: "/journal/analytics", label: "Analytics" },
    ],
  },
  { href: "/weekly-review", label: "Weekly Review", icon: "review", section: "tracking" },
  { href: "/ledger", label: "Real Money Ledger", icon: "ledger", section: "tracking" },
  { href: "/prop-journey", label: "Prop Journey", icon: "journey", section: "tracking" },
  { href: "/creator/episodes", label: "Episode Builder", icon: "journal", section: "creator" },
  { href: "/scoreboard", label: "Scoreboard", icon: "scoreboard", section: "creator" },
];

const PAGE_META: Array<{
  match: (pathname: string) => boolean;
  title: string;
  subtitle: string;
  icon: string;
}> = [
  {
    match: (pathname) => pathname === "/dashboard" || pathname === "/",
    title: "Dashboard",
    subtitle: "Your Futures From Zero workspace.",
    icon: "dashboard",
  },
  {
    match: (pathname) => pathname.startsWith("/trading-desk"),
    title: "Daily Trading Desk",
    subtitle: "Plan the session, enforce risk and review execution.",
    icon: "desk",
  },
  {
    match: (pathname) => pathname.startsWith("/economic-calendar"),
    title: "Economic Calendar",
    subtitle: "High-impact macro events that can move futures markets.",
    icon: "calendar",
  },
  {
    match: (pathname) => pathname.startsWith("/tools/risk-calculator"),
    title: "Risk Calculator",
    subtitle: "Position sizing for futures and prop challenges.",
    icon: "calc",
  },
  {
    match: (pathname) => pathname.startsWith("/tools/trading-guardrails"),
    title: "Trading Guardrails",
    subtitle: "Personal trading limits and news lockout rules.",
    icon: "calc",
  },
  {
    match: (pathname) => pathname.startsWith("/challenges"),
    title: "Challenge / Funded",
    subtitle: "Track evaluation progress, funded protection and payout readiness.",
    icon: "flag",
  },
  {
    match: (pathname) => pathname.startsWith("/journal/review"),
    title: "Trade Review",
    subtitle: "Review closed trades from chart screenshots and journal context.",
    icon: "journal",
  },
  {
    match: (pathname) => pathname.startsWith("/journal/import"),
    title: "CSV Trade Import",
    subtitle: "Import DeepCharts closed trades into your journal.",
    icon: "journal",
  },
  {
    match: (pathname) => pathname.startsWith("/journal/analytics"),
    title: "Journal Analytics",
    subtitle: "Measure trading performance and find repeatable edges.",
    icon: "journal",
  },
  {
    match: (pathname) => pathname.startsWith("/journal"),
    title: "Trade Journal",
    subtitle: "Plan trades, review execution and build a repeatable process.",
    icon: "journal",
  },
  {
    match: (pathname) => pathname.startsWith("/weekly-review"),
    title: "Weekly Review",
    subtitle: "Turn weekly performance and behavior into actionable trading lessons.",
    icon: "review",
  },
  {
    match: (pathname) => pathname.startsWith("/ledger"),
    title: "Real Money Ledger",
    subtitle: "Track challenge fees, resets, platform costs and real payouts.",
    icon: "ledger",
  },
  {
    match: (pathname) => pathname.startsWith("/prop-journey"),
    title: "Prop Journey",
    subtitle: "Measure the real cash economics of your path from evaluation to payout.",
    icon: "journey",
  },
  {
    match: (pathname) => pathname.startsWith("/creator/episodes"),
    title: "Episode Builder",
    subtitle: "Turn FFZ trading data into a concise creator brief.",
    icon: "journal",
  },
  {
    match: (pathname) => pathname.startsWith("/scoreboard"),
    title: "Creator Scoreboard",
    subtitle: "Your Futures From Zero journey graphic for episodes and OBS.",
    icon: "scoreboard",
  },
  {
    match: (pathname) => pathname.startsWith("/upgrade"),
    title: "FFZ Plans",
    subtitle: "Choose the FFZ access level that fits your trading workflow.",
    icon: "plan",
  },
];

function Icon({ name }: { name: string }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  const icons: Record<string, ReactNode> = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="4" rx="1.5"/><rect x="14" y="11" width="7" height="10" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></>,
    desk: <><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10M9 16v4M15 16v4M7 12l3-3 2 2 4-4 1 1"/></>,
    calc: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h.1M8 15h2M12 15h2M16 15h.1M8 18h2M12 18h4"/></>,
    flag: <><path d="M5 21V4"/><path d="M5 5h10l-1.5 3L15 11H5"/></>,
    journal: <><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19M9 6h6M9 10h6"/></>,
    review: <><path d="M9 4h6M9 2h6v4H9z"/><path d="M7 4H5v17h14V4h-2"/><path d="m8 12 2 2 5-5M8 18h8"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h2M11 14h2M15 14h2M7 18h2M11 18h2"/></>,
    ledger: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h4M7 16h6M16 14v4M14 16h4"/></>,
    journey: <><path d="M4 18V6M4 18h16"/><path d="m7 15 4-4 3 2 5-6"/><path d="M16 7h3v3"/></>,
    scoreboard: <><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M7 8h3M14 8h3M7 12h10M8 21h8M12 18v3"/></>,
    plan: <><path d="M4 7h16M4 12h16M4 17h10"/><path d="m17 15 3 2-3 2"/></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    chevron: <path d="m9 6 6 6-6 6"/>,
    database: <><ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v6c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 11v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></>,
    logout: <><path d="M10 5H5v14h5"/><path d="m15 8 4 4-4 4M19 12H9"/></>,
  };

  return <svg {...common}>{icons[name] ?? icons.dashboard}</svg>;
}

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard" || pathname === "/";
  return pathname.startsWith(href);
}

function isSubActive(pathname: string, href: string) {
  if (href === "/journal") return pathname === "/journal";
  return pathname.startsWith(href);
}

function userLabel(user: AuthUser) {
  return user.displayName?.trim() || user.email.split("@")[0] || "Trader";
}

function userInitials(user: AuthUser) {
  const parts = userLabel(user).split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0]?.slice(0, 2).toUpperCase() || "FF";
}

function accessDescription(user: AuthUser) {
  if (user.access === "CREATOR") return "Pro included with creator access";
  if (user.access === "FOUNDER") return "Lifetime Pro access";
  if (user.access === "PRO") return "Active FFZ Pro access";
  return "Free plan";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [authState, setAuthState] = useState<"loading" | "authenticated" | "unauthenticated">("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const navigationRef = useRef<HTMLElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const isAuthPage = ["/login", "/register", "/forgot-password", "/reset-password"].includes(pathname);
  const isOverlayPage = pathname.startsWith("/overlays/");
  const isPublicCalculator = pathname === "/tools/risk-calculator";
  const bypassShell = isAuthPage || isOverlayPage;

  useEffect(() => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
    navigationRef.current?.querySelectorAll("details[open]").forEach((item) => item.removeAttribute("open"));
  }, [pathname]);

  useEffect(() => {
    function closeNavigation() {
      navigationRef.current?.querySelectorAll("details[open]").forEach((item) => item.removeAttribute("open"));
      setMobileOpen(false);
    }
    function onPointerDown(event: PointerEvent) {
      if (!navigationRef.current?.contains(event.target as Node) &&
          !(event.target as HTMLElement).closest("[data-navigation-toggle]")) closeNavigation();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeNavigation();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;

    function onPointerDown(event: PointerEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountMenuOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (pathname !== "/journal/trades") return;
    if (window.sessionStorage.getItem("ffz:open-log-trade") !== "1") return;

    let cancelled = false;
    let timeoutId: number | undefined;
    let attempts = 0;

    function tryOpenEditor() {
      if (cancelled) return;
      const button = Array.from(contentRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])
        .find((candidate) => candidate.textContent?.trim() === "+ LOG TRADE");

      if (button) {
        window.sessionStorage.removeItem("ffz:open-log-trade");
        button.click();
        return;
      }

      attempts += 1;
      if (attempts < 20) {
        timeoutId = window.setTimeout(tryOpenEditor, 50);
      } else {
        window.sessionStorage.removeItem("ffz:open-log-trade");
      }
    }

    timeoutId = window.setTimeout(tryOpenEditor, 0);
    return () => {
      cancelled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [pathname]);

  useEffect(() => {
    if (bypassShell) {
      setAuthState("unauthenticated");
      setUser(null);
      return;
    }

    let cancelled = false;

    async function checkAuth() {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });

        if (!response.ok) {
          if (!cancelled) {
            setAuthState("unauthenticated");
            setUser(null);

            if (!isPublicCalculator) {
              const next = encodeURIComponent(pathname);
              router.replace(`/login?next=${next}`);
            }
          }
          return;
        }

        const json = await response.json() as { data: AuthUser };

        if (!cancelled) {
          setUser(json.data);
          setAuthState("authenticated");
        }
      } catch {
        if (!cancelled) {
          setAuthState("unauthenticated");
          setUser(null);

          if (!isPublicCalculator) {
            router.replace("/login");
          }
        }
      }
    }

    void checkAuth();

    return () => {
      cancelled = true;
    };
  }, [bypassShell, isPublicCalculator, pathname, router]);

  function openJournalTradeEditor() {
    const button = Array.from(contentRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])
      .find((candidate) => candidate.textContent?.trim() === "+ LOG TRADE");
    if (!button) return false;
    button.click();
    return true;
  }

  function logTrade() {
    setAccountMenuOpen(false);

    if (pathname === "/journal/trades") {
      let attempts = 0;
      const tryOpen = () => {
        if (openJournalTradeEditor()) return;
        attempts += 1;
        if (attempts < 12) window.setTimeout(tryOpen, 50);
      };
      tryOpen();
      return;
    }

    window.sessionStorage.setItem("ffz:open-log-trade", "1");
    router.push("/journal/trades");
  }

  async function logout() {
    setAccountMenuOpen(false);
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setAuthState("unauthenticated");
    router.replace("/login");
    router.refresh();
  }

  const page = useMemo(
    () => PAGE_META.find((item) => item.match(pathname)) ?? PAGE_META[0],
    [pathname],
  );

  const primaryItems = ["/dashboard", "/trading-desk", "/tools/risk-calculator", "/journal", "/weekly-review", "/economic-calendar"].map((href) => NAV_ITEMS.find((item) => item.href === href)!);
  const accountItems = NAV_ITEMS.filter((item) => ["/challenges", "/ledger", "/prop-journey"].includes(item.href));
  const creatorItems = user?.role === "CREATOR"
    ? NAV_ITEMS.filter((item) => item.section === "creator")
    : [];

  if (bypassShell) {
    return <>{children}</>;
  }

  // Public calculator remains immediately usable for guests/direct loads while
  // authenticated client-side navigation keeps the already-mounted shell.
  if (isPublicCalculator && authState !== "authenticated") {
    return <>{children}</>;
  }

  if (authState !== "authenticated" || !user) {
    return (
      <div className={styles.authLoading}>
        <span />
        <strong>FFZ PLATFORM</strong>
        <small>Checking session...</small>
      </div>
    );
  }

  const name = userLabel(user);
  const initials = userInitials(user);

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <button className={styles.mobileToggle} type="button" data-navigation-toggle
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen}
            aria-controls="ffz-main-navigation" onClick={() => setMobileOpen((current) => !current)}>
            <Icon name={mobileOpen ? "close" : "menu"} />
          </button>
          <Link href="/dashboard" className={styles.brand} aria-label="Futures From Zero dashboard">
            <Image src="/ffz-logo.png" alt="Futures From Zero" width={420} height={130} priority className={styles.logo} />
          </Link>
          <nav id="ffz-main-navigation" ref={navigationRef} className={`${styles.nav} ${mobileOpen ? styles.navOpen : ""}`} aria-label="Main navigation">
            {primaryItems.map((item) => (
              <div className={styles.navEntry} key={item.href}>
                <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined}
                  className={`${styles.navItem} ${(isActive(pathname, item.href) || item.children?.some((child) => isSubActive(pathname, child.href))) ? styles.active : ""}`}>
                  {item.label === "Economic Calendar" ? "Calendar" : item.label}
                </Link>
                {item.children && <NavDropdown title={item.label + " options"} compact items={item.children} pathname={pathname} />}
              </div>
            ))}
            <NavDropdown title="Accounts" items={accountItems} pathname={pathname} />
            {creatorItems.length > 0 && <NavDropdown title="Creator" items={creatorItems} pathname={pathname} />}
          </nav>
          <div className={styles.headerActions}>
            <button className={styles.logTradeButton} type="button" onClick={logTrade}>
              <span>+</span>
              <b>Log trade</b>
            </button>

            <div className={styles.accountMenuWrap} ref={accountMenuRef}>
              <button
                className={styles.accountButton}
                type="button"
                aria-label={`Account menu, ${name}, FFZ ${user.access}`}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((current) => !current)}
              >
                <span className={styles.accountAvatar}>{initials}</span>
                <span className={styles.accountButtonCopy}>
                  <strong>{name}</strong>
                  <small>FFZ {user.access}</small>
                </span>
                <span className={`${styles.accountChevron} ${accountMenuOpen ? styles.accountChevronOpen : ""}`}>
                  <Icon name="chevron" />
                </span>
              </button>

              {accountMenuOpen && (
                <div className={styles.accountMenu} role="menu">
                  <div className={styles.accountSummary}>
                    <span className={styles.accountSummaryAvatar}>{initials}</span>
                    <span>
                      <strong>{name}</strong>
                      <small title={user.email}>{user.email}</small>
                      <b>FFZ {user.access}</b>
                    </span>
                  </div>

                  <div className={styles.accountMenuDivider} />

                  <Link
                    href="/upgrade"
                    className={styles.accountMenuItem}
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span className={styles.accountMenuIcon}><Icon name="plan" /></span>
                    <span>
                      <strong>Plan &amp; Billing</strong>
                      <small>{accessDescription(user)}</small>
                    </span>
                  </Link>

                  <div className={styles.accountMenuDivider} />

                  <Link
                    href="/pricing"
                    className={styles.accountMenuItem}
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span className={styles.accountMenuIcon}><Icon name="plan" /></span>
                    <span>
                      <strong>Pricing</strong>
                      <small>Public plans and pricing</small>
                    </span>
                  </Link>

                  <Link
                    href="/terms"
                    className={styles.accountMenuItem}
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span className={styles.accountMenuIcon}><Icon name="journal" /></span>
                    <span>
                      <strong>Terms of Service</strong>
                      <small>Terms for using FFZ</small>
                    </span>
                  </Link>

                  <Link
                    href="/privacy"
                    className={styles.accountMenuItem}
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span className={styles.accountMenuIcon}><Icon name="database" /></span>
                    <span>
                      <strong>Privacy Policy</strong>
                      <small>How FFZ handles data</small>
                    </span>
                  </Link>

                  <Link
                    href="/refund"
                    className={styles.accountMenuItem}
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <span className={styles.accountMenuIcon}><Icon name="review" /></span>
                    <span>
                      <strong>Refund Policy</strong>
                      <small>Refund eligibility and requests</small>
                    </span>
                  </Link>

                  <div className={styles.accountMenuDivider} />

                  <button className={styles.accountMenuItem} type="button" role="menuitem" onClick={() => void logout()}>
                    <span className={styles.accountMenuIcon}><Icon name="logout" /></span>
                    <span>
                      <strong>Sign out</strong>
                      <small>End this FFZ session</small>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className={styles.stage}>
        {pathname !== "/dashboard" && (
          <div className={styles.pageIdentity}><h1>{page.title}</h1></div>
        )}
        {!pathname.startsWith("/economic-calendar") && !pathname.startsWith("/upgrade") && (
          <EconomicCalendarAlert />
        )}

        <div className={styles.content} ref={contentRef}>{children}</div>
      </div>
    </div>
  );
}

function NavDropdown({ title, items, pathname, compact = false }: { title: string; items: NavChild[]; pathname: string; compact?: boolean }) {
  const active = items.some((item) => isSubActive(pathname, item.href));
  return (
    <details className={`${styles.dropdown} ${active && !compact ? styles.active : ""}`}>
      <summary className={compact ? styles.compactTrigger : styles.groupTrigger} aria-label={title}>
        {!compact && title}<Icon name="chevron" />
      </summary>
      <div className={styles.dropdownPanel}>
        {items.map((item) => (
          <Link href={item.href} key={item.href} aria-current={isSubActive(pathname, item.href) ? "page" : undefined}
            onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>
            {item.label}
          </Link>
        ))}
      </div>
    </details>
  );
}
