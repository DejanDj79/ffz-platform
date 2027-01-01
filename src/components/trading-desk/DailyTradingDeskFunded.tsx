"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchChallenges } from "@/lib/challenges/api-client";
import { calculateChallengeMetrics } from "@/lib/challenges/calculations";
import { calculateFundedPayoutSummary, effectiveChallengeAfterPayouts } from "@/lib/challenges/funded";
import type { Challenge } from "@/lib/challenges/types";
import { fetchEconomicCalendar } from "@/lib/economic-calendar/api-client";
import type { EconomicCalendarPayload } from "@/lib/economic-calendar/types";
import { fetchTrades, JOURNAL_TRADES_CHANGED_EVENT } from "@/lib/journal/api-client";
import { accountOptions, calendarScopeHref } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import type { TradeApiModel } from "@/lib/journal/types";
import { fetchLedgerEntries } from "@/lib/ledger/api-client";
import type { LedgerEntryApiModel } from "@/lib/ledger/types";
import { tradingDeskResults } from "@/lib/trading-desk/daily-results";
import styles from "./TradingDeskWorkspace.module.css";

const ACCOUNT_KEY = "ffz-trading-desk-account-v2";
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const signedUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2, signDisplay: "exceptZero" });
const timeEt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false });
const dateEt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric" });
const tone = (value: number) => value > 0 ? styles.positive : value < 0 ? styles.negative : "";
const countdown = (date: string, now: Date) => {
  const mins = Math.max(0, Math.ceil((Date.parse(date) - now.getTime()) / 60000));
  return mins < 60 ? `in ${mins}m` : `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
};

type DeskData = { challenges: Challenge[]; trades: TradeApiModel[]; ledger: LedgerEntryApiModel[] };

export function DailyTradingDeskFunded() {
  const [now, setNow] = useState(() => new Date());
  const [account, setAccount] = useState("ALL");
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<DeskData | null>(null);
  const [calendar, setCalendar] = useState<EconomicCalendarPayload | null>(null);
  const [error, setError] = useState("");
  const [calendarError, setCalendarError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [synced, setSynced] = useState<Date | null>(null);

  useEffect(() => {
    try {
      const previous = window.localStorage.getItem(ACCOUNT_KEY);
      const legacy = JSON.parse(window.localStorage.getItem("ffz-trading-desk-settings-v1") ?? "{}");
      setAccount(previous || (typeof legacy?.accountId === "string" && legacy.accountId) || "ALL");
    } catch { /* preference is optional */ }
    setHydrated(true);
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (hydrated) {
      try { window.localStorage.setItem(ACCOUNT_KEY, account); } catch { /* preference is optional */ }
    }
  }, [account, hydrated]);

  const load = useCallback(async () => {
    setRefreshing(true);
    const [desk, news] = await Promise.allSettled([
      Promise.all([fetchChallenges(), fetchTrades(), fetchLedgerEntries()]),
      fetchEconomicCalendar(),
    ]);
    if (desk.status === "fulfilled") {
      const [challenges, trades, ledger] = desk.value;
      setData({ challenges, trades, ledger });
      setSynced(new Date());
      setError("");
    } else {
      setError("Trading data could not be refreshed. Figures are unavailable until the next successful sync.");
    }
    if (news.status === "fulfilled") {
      setCalendar(news.value);
      setCalendarError(false);
    } else { setCalendarError(true); }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
    return () => { window.clearInterval(timer); window.removeEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh); };
  }, [load]);

  const accounts = useMemo(() => accountOptions(data?.challenges ?? [], data?.trades ?? []), [data]);
  const scope = account === "ALL" || account === "NONE" || accounts.some((item) => item.id === account) ? account : "ALL";
  const selected = data?.challenges.find((item) => item.id === scope) ?? null;
  const results = useMemo(() => tradingDeskResults(data?.trades ?? [], now, scope), [data, now, scope]);
  const effective = selected && data ? effectiveChallengeAfterPayouts(selected, data.ledger) : null;
  const metrics = effective ? calculateChallengeMetrics(effective) : null;
  const funded = selected && data ? calculateFundedPayoutSummary(selected, data.trades, data.ledger) : null;
  const day = marketDateKey(now);
  const events = (calendar?.events ?? []).filter((event) => event.impact === "High" &&
    (event.currency === "USD" || event.country === "US") && marketDateKey(event.date) === day &&
    Date.parse(event.date) >= now.getTime()).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const historyHref = calendarScopeHref("/journal", day.slice(0, 7), scope);
  const ready = Boolean(data && !error);

  return (
    <main className={styles.page}>
      <section className={styles.toolbar}>
        <label>Account<select value={scope} onChange={(event) => setAccount(event.target.value)} aria-label="Trading account">
          <option value="ALL">All accounts</option><option value="NONE">No challenge</option>
          {accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <div className={styles.clock}><strong>{dateEt.format(now)}</strong><small>New York {timeEt.format(now)} ET · Local {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></div>
        <div className={styles.actions}><button type="button" onClick={() => void load()} disabled={refreshing}>{refreshing ? "Syncing…" : "Refresh"}</button><Link href="/tools/risk-calculator">Risk Calculator</Link></div>
      </section>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!data && !error && <p className={styles.status} role="status">Loading trading data…</p>}
      <section className={styles.metrics} aria-label="Today's trading results">
        <article><span>Today's net P&amp;L</span><strong className={ready ? tone(results.netCents) : ""}>{ready ? signedUsd.format(results.netCents / 100) : "—"}</strong><small>Closed trades · ET</small></article>
        <article><span>Trades today</span><strong>{ready ? results.stats.closedTrades : "—"}</strong><small>{ready ? `${results.stats.wins}W / ${results.stats.losses}L / ${results.stats.breakeven}BE` : "Awaiting data"}</small></article>
        <article><span>Remaining drawdown</span><strong>{ready && metrics ? usd.format(metrics.remainingDrawdown) : "—"}</strong><small>{selected?.name ?? "Select a prop account"}</small></article>
        <article><span>{funded?.isFunded ? "Payout available" : "Target remaining"}</span><strong>{ready && metrics ? usd.format(funded?.isFunded ? funded.grossPayoutAvailable : metrics.profitTargetRemaining) : "—"}</strong><small>{ready && funded?.isFunded ? (funded.eligible ? "Eligible" : `${funded.readinessPct}% ready`) : "Prop account only"}</small></article>
      </section>
      <section className={styles.grid}>
        <article className={styles.panel}>
          <header><h2>Today's instruments</h2><Link href={historyHref}>Open Journal →</Link></header>
          {ready && results.instruments.length ? <div className={styles.tableWrap}><table>
            <thead><tr><th>Instrument</th><th>Trades</th><th>Contracts</th><th>Net P&amp;L</th></tr></thead>
            <tbody>{results.instruments.map((row) => <tr key={row.instrument}><td>{row.instrument}</td><td>{row.count}</td><td>{row.contracts}</td><td className={tone(row.netCents)}>{signedUsd.format(row.netCents / 100)}</td></tr>)}</tbody>
          </table></div> : <p className={styles.status}>{ready ? "No closed trades today." : "Awaiting trading data."}</p>}
        </article>
        <article className={styles.panel}>
          <header><h2>Upcoming USD high-impact news</h2><Link href="/economic-calendar">Calendar →</Link></header>
          {calendarError ? <p className={styles.status}>Economic calendar unavailable.</p> : !calendar ? <p className={styles.status}>Loading economic calendar…</p> : <>
            {calendar.stale && <p className={styles.status}>Cached news feed; check the full calendar for updates.</p>}
            {events.length ? <div className={styles.news}>{events.map((event) => <div key={event.id}><span>{timeEt.format(new Date(event.date))} ET</span><strong>{event.title}</strong><small>{countdown(event.date, now)}</small></div>)}</div> : <p className={styles.status}>No upcoming USD high-impact events today.</p>}
          </>}
        </article>
      </section>
      {ready && selected && metrics && <section className={styles.panel}>
        <header><h2>{selected.name}</h2><Link href="/challenges">Manage account →</Link></header>
        <div className={styles.accountMetrics}>
          <div><span>Balance</span><strong>{usd.format(selected.currentBalance)}</strong></div>
          <div><span>Drawdown floor</span><strong>{usd.format(metrics.drawdownFloor)}</strong></div>
          <div><span>Firm daily loss allowance</span><strong>{metrics.remainingDailyLoss == null ? "No rule" : usd.format(metrics.remainingDailyLoss)}</strong></div>
          <div><span>Status</span><strong>{selected.status.replaceAll("_", " ")}</strong></div>
        </div>
      </section>}
      <footer className={styles.footer}><Link href="/journal/trades">Trade history &amp; planned trades →</Link>{synced && <small>Last successful sync {timeEt.format(synced)} ET</small>}</footer>
    </main>
  );
}
