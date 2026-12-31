"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { fetchChallenges } from "@/lib/challenges/api-client";
import type { Challenge } from "@/lib/challenges/types";
import { fetchTrades, JOURNAL_TRADES_CHANGED_EVENT } from "@/lib/journal/api-client";
import { ALL_ACCOUNTS, NO_CHALLENGE, accountOptions, buildJournalCalendar, calendarScopeHref, defaultCalendarDay, shiftCalendarMonth, validCalendarMonth } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import { calculateJournalStats } from "@/lib/journal/stats";
import { tradeDurationMs } from "@/lib/journal/trade-review";
import type { TradeApiModel } from "@/lib/journal/types";
import styles from "./JournalCalendar.module.css";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dateFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2, signDisplay: "exceptZero" });
const compactUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const money = (cents: number) => usd.format(cents / 100);
const valueClass = (cents: number) => cents > 0 ? styles.positive : cents < 0 ? styles.negative : "";
const dayClass = (cents: number, count: number) => !count ? styles.empty : cents > 0 ? styles.win : cents < 0 ? styles.loss : styles.flat;
const tradeCount = (count: number) => `${count} ${count === 1 ? "trade" : "trades"}`;
const dateLabel = (date: string) => dateFormat.format(new Date(date + "T00:00:00Z"));

function duration(trade: TradeApiModel) {
  const ms = tradeDurationMs(trade);
  if (ms == null) return "—";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function JournalCalendarWorkspace() {
  const params = useSearchParams();
  const today = marketDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const rawMonth = params.get("month");
  const month = validCalendarMonth(rawMonth) ? rawMonth : currentMonth;
  const account = params.get("account") || ALL_ACCOUNTS;
  const [selection, setSelection] = useState<{ month: string; account: string; day: string } | null>(null);
  const [data, setData] = useState<{ trades: TradeApiModel[]; challenges: Challenge[] } | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError("");
    Promise.all([fetchTrades(), fetchChallenges()]).then(([trades, challenges]) => {
      if (!cancelled) setData({ trades, challenges });
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load Journal.");
    });
    return () => { cancelled = true; };
  }, [version]);

  useEffect(() => {
    const refresh = () => setVersion((current) => current + 1);
    window.addEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
  }, []);

  const accounts = useMemo(() => accountOptions(data?.challenges ?? [], data?.trades ?? []), [data]);
  const calendar = useMemo(() => buildJournalCalendar(data?.trades ?? [], month, account), [data, month, account]);
  const stats = useMemo(() => calculateJournalStats(calendar.monthTrades), [calendar]);
  const tradingDays = calendar.days.filter((day) => day.trades.length > 0);
  const winningDays = tradingDays.filter((day) => day.netCents > 0).length;
  const losingDays = tradingDays.filter((day) => day.netCents < 0).length;
  const selectedDate = selection?.month === month && selection.account === account ? selection.day : defaultCalendarDay(calendar.days, today);
  const selected = calendar.days.find((day) => day.date === selectedDate);
  const dateStats = selected ? calculateJournalStats(selected.trades) : null;

  function changeScope(nextMonth: string, nextAccount: string) {
    setSelection(null);
    window.history.replaceState(null, "", calendarScopeHref("/journal", nextMonth, nextAccount));
  }

  return (
    <main className={styles.page}>
      <div className={styles.controls}>
        <div className={styles.monthNav}>
          <button aria-label="Previous month" type="button" onClick={() => changeScope(shiftCalendarMonth(month, -1), account)}>‹</button>
          <h2>{monthFormat.format(new Date(month + "-01T00:00:00Z"))}</h2>
          <button aria-label="Next month" type="button" onClick={() => changeScope(shiftCalendarMonth(month, 1), account)}>›</button>
          <button className={styles.todayButton} type="button" onClick={() => changeScope(currentMonth, account)}>This month</button>
        </div>
        <label className={styles.account}>Account
          <select aria-label="Trading account" value={account} onChange={(event) => changeScope(month, event.target.value)}>
            <option value={ALL_ACCOUNTS}>All accounts</option>
            <option value={NO_CHALLENGE}>No challenge</option>
            {accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            {account !== ALL_ACCOUNTS && account !== NO_CHALLENGE && !accounts.some(({ id }) => id === account) && <option value={account}>Unknown challenge</option>}
          </select>
        </label>
      </div>
      {error ? <div className={styles.status} role="alert">{error} <button type="button" onClick={() => setVersion((value) => value + 1)}>Retry</button></div> :
        !data ? <div className={styles.status} role="status">Loading Journal…</div> : <>
          <section className={styles.metrics} aria-label="Monthly results">
            <article><span>Net P&amp;L</span><strong className={valueClass(calendar.netCents)}>{money(calendar.netCents)}</strong><small>{tradingDays.length} trading days · after fees</small></article>
            <article><span>Trades</span><strong>{stats.closedTrades}</strong><small>{stats.wins}W / {stats.losses}L / {stats.breakeven}BE</small></article>
            <article><span>Win rate</span><strong>{stats.winRate == null ? "—" : stats.winRate + "%"}</strong><small>Excludes breakeven trades</small></article>
            <article><span>Winning days</span><strong>{winningDays} / {tradingDays.length}</strong><small>{losingDays} losing · {tradingDays.length - winningDays - losingDays} break-even</small></article>
          </section>
          <section className={styles.calendar} aria-label="Daily trading results">
            <div className={styles.weekHeader}>
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name}>{name}</span>)}
              <span className={styles.weekHeading}>Week total</span>
            </div>
            {calendar.weeks.map((week, index) => (
              <div className={styles.weekRow} key={index}>
                {week.days.map((day, position) => day ? (
                  <button key={day.date} type="button" className={`${styles.day} ${dayClass(day.netCents, day.trades.length)}`}
                    aria-pressed={selectedDate === day.date} aria-current={day.date === today ? "date" : undefined}
                    aria-label={`${dateLabel(day.date)}, ${day.trades.length ? money(day.netCents) + ", " + tradeCount(day.trades.length) : "no trades"}`}
                    onClick={() => setSelection({ month, account, day: day.date })}>
                    <span className={styles.dayNumber}>{Number(day.date.slice(-2))}</span>
                    {day.trades.length > 0 ? <>
                      <strong className={styles.dayPnl} title={money(day.netCents)}><span className={styles.fullValue}>{money(day.netCents)}</span><span className={styles.compactValue}>{Math.abs(day.netCents) >= 100000 ? compactUsd.format(day.netCents / 100) : money(day.netCents)}</span></strong>
                      <span className={styles.dayCount}>{day.trades.length}<span className={styles.countSuffix}> {day.trades.length === 1 ? "trade" : "trades"}</span></span>
                    </> : <span className={styles.noTrades}>—</span>}
                  </button>
                ) : <div key={position} className={styles.outside} aria-hidden="true" />)}
                <div className={styles.weekTotal} aria-label={`Week ${index + 1}, ${money(week.netCents)}, ${tradeCount(week.tradeCount)}`}>
                  <span className={styles.mobileWeek}>Week {index + 1}</span>
                  <strong className={valueClass(week.netCents)}>{week.tradeCount ? money(week.netCents) : "—"}</strong>
                  <small>{tradeCount(week.tradeCount)}</small>
                </div>
              </div>
            ))}
            <div className={styles.calendarFooter}>
              <div className={styles.legend}><span><i className={styles.win} />Profit</span><span><i className={styles.loss} />Loss</span><span><i className={styles.flat} />Break-even</span><span><i className={styles.empty} />No trades</span></div>
              <span>Closed trades · New York time (ET)</span>
            </div>
          </section>
          {selected && dateStats && <section className={styles.detail} aria-label="Selected day trades">
            <header className={styles.detailHeader}>
              <div><h2>{dateLabel(selected.date)}</h2><small>{tradeCount(selected.trades.length)} · {dateStats.wins}W / {dateStats.losses}L / {dateStats.breakeven}BE</small></div>
              <div className={styles.detailResults}><strong className={valueClass(selected.netCents)}>{money(selected.netCents)}</strong><small>Daily net P&amp;L</small></div>
            </header>
            {selected.trades.length ? <div className={styles.tableWrap}>
              <table className={styles.tradeTable}>
                <thead><tr><th>Closed (ET)</th><th>Instrument</th><th>Side</th><th>Contracts</th><th>Duration</th><th>Setup</th><th className={styles.numeric}>Net P&amp;L</th><th><span className={styles.srOnly}>Review</span></th></tr></thead>
                <tbody>{selected.trades.map((trade) => <tr key={trade.id}>
                  <td>{timeFormat.format(new Date(trade.closedAt!))}</td><td>{trade.instrument}</td><td>{trade.direction}</td><td>{trade.contracts}</td><td>{duration(trade)}</td><td>{trade.setup || "—"}</td>
                  <td className={`${styles.numeric} ${valueClass(trade.netPnl!)}`}>{usd.format(trade.netPnl!)}</td>
                  <td><Link href={`/journal/review?trade=${encodeURIComponent(trade.id)}`}>Review</Link></td>
                </tr>)}</tbody>
              </table>
            </div> : <p className={styles.emptyDetail}>No closed trades for this day.</p>}
            <footer className={styles.detailFooter}><Link href={calendarScopeHref("/journal/trades", month, account)}>View month trade history →</Link></footer>
          </section>}
        </>}
    </main>
  );
}
