"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { fetchChallenges } from "@/lib/challenges/api-client";
import type { Challenge } from "@/lib/challenges/types";
import { fetchTrades, JOURNAL_TRADES_CHANGED_EVENT } from "@/lib/journal/api-client";
import type { TradeApiModel } from "@/lib/journal/types";
import { fetchLedgerEntries } from "@/lib/ledger/api-client";
import type { LedgerEntryApiModel } from "@/lib/ledger/types";
import { fetchEconomicCalendar } from "@/lib/economic-calendar/api-client";
import type { EconomicCalendarPayload } from "@/lib/economic-calendar/types";
import { countdownText, nextHighImpactEvent } from "@/lib/economic-calendar/client-utils";
import { calculateDashboardSummary, type EquityPoint } from "@/lib/dashboard/summary";
import { dashboardPeriodResults, EQUITY_PERIODS, sampleTrend, type EquityPeriod } from "@/lib/dashboard/equity-period";
import { marketDateKey } from "@/lib/journal/market-time";
import { DashboardRecentTrades } from "./DashboardRecentTrades";
import styles from "./DashboardOverview.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dateEt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const eventEt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const periodLabels: Record<EquityPeriod, string> = { Day: "Today", Week: "Week", Month: "Month", All: "All" };

function tone(value: number | null) {
  return value == null || value === 0 ? styles.neutral : value > 0 ? styles.positive : styles.negative;
}
function signed(value: number) { return value > 0 ? "+" + money.format(value) : money.format(value); }
function amount(value: number | null) { return value == null ? "—" : money.format(value); }

function geometry(values: number[], width: number, height: number, padding: number) {
  let min = 0;
  let max = 0;
  for (const value of values) { min = Math.min(min, value); max = Math.max(max, value); }
  if (min === max) { min = -1; max = 1; }
  const y = (value: number) => padding + (max - value) / (max - min) * (height - padding * 2);
  const x = (index: number) => padding + index / Math.max(1, values.length - 1) * (width - padding * 2);
  const points = sampleTrend(values);
  const path = points.map(({ value, index }, i) => `${i === 0 ? "M" : "L"}${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
  const zero = y(0);
  const area = `${path} L${x(values.length - 1)},${zero} L${x(0)},${zero} Z`;
  return { path, area, zero, min, max };
}

function Trend({ values, label, color }: { values: number[]; label: string; color: string }) {
  const id = useId();
  if (!values.length) return <div className={styles.trendPlaceholder} aria-hidden="true" />;
  const { path, area, zero } = geometry(values, 180, 38, 2);
  return (
    <svg className={`${styles.trend} ${color}`} viewBox="0 0 180 38" preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".18" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".035" />
        </linearGradient>
      </defs>
      <line x1="2" x2="178" y1={zero} y2={zero} className={styles.trendBaseline} />
      <path d={area} fill={`url(#${id})`} />
      <path d={path} stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

function EquityHistory({ points, values, color }: { points: EquityPoint[]; values: number[]; color: string }) {
  if (!points.length) return <p className={styles.empty}>No closed trades in this period.</p>;
  const { path, area, zero, min, max } = geometry(values, 700, 180, 8);
  return <div className={styles.history}>
    <div className={styles.historyPlot}>
      <svg viewBox="0 0 700 180" role="img" aria-label="Selected period cumulative realized equity" className={color} preserveAspectRatio="none">
        {[.25, .5, .75].map((fraction) => <line key={fraction} x1="8" x2="692" y1={fraction * 180} y2={fraction * 180} className={styles.trendBaseline} />)}
        <line x1="8" x2="692" y1={zero} y2={zero} className={styles.zeroLine} />
        <path d={area} fill="currentColor" opacity=".08" />
        <path d={path} stroke="currentColor" fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className={styles.historyScale}><span>{money.format(max)}</span><span>{money.format((min + max) / 2)}</span><span>{money.format(min)}</span></div>
    </div>
    <div className={styles.historyDates}><span>{dateEt.format(new Date(points[0].timestamp))}</span><span>Closed-trade sequence · ET</span><span>{dateEt.format(new Date(points.at(-1)!.timestamp))}</span></div>
  </div>;
}

type DashboardData = { challenges: Challenge[]; trades: TradeApiModel[]; ledger: LedgerEntryApiModel[] };

export function DashboardFunded() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [calendar, setCalendar] = useState<EconomicCalendarPayload | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [period, setPeriod] = useState<EquityPeriod>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [calendarError, setCalendarError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [challenges, trades, ledger] = await Promise.all([fetchChallenges(), fetchTrades(), fetchLedgerEntries()]);
        if (!cancelled) setData({ challenges, trades, ledger });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load Dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [retry]);
  useEffect(() => {
    const refresh = () => setRetry((previous) => previous + 1);
    window.addEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
  }, []);
  useEffect(() => {
    let cancelled = false;
    async function loadCalendar() {
      try {
        const next = await fetchEconomicCalendar();
        if (!cancelled) { setCalendar(next); setCalendarError(false); }
      } catch {
        if (!cancelled) setCalendarError(true);
      }
    }
    void loadCalendar();
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    const refresh = window.setInterval(() => void loadCalendar(), 60000);
    return () => { cancelled = true; window.clearInterval(clock); window.clearInterval(refresh); };
  }, []);

  const marketDay = marketDateKey(now);
  const results = useMemo(() => dashboardPeriodResults(data?.trades ?? [], period, marketDay), [data, period, marketDay]);
  // Account/ledger calculations intentionally use the full history, not the selected period.
  // Updating every minute keeps timed funded payout eligibility current without recalculating every second.
  const minute = Math.floor(now.getTime() / 60000);
  const summary = useMemo(() => calculateDashboardSummary(data?.challenges ?? [], data?.trades ?? [], data?.ledger ?? [], new Date(minute * 60000)), [data, minute]);
  const ready = data != null && !loading && !error;
  const { journal, performance, drawdown } = results;
  const decided = journal.wins + journal.losses;
  const challenge = summary.challenge.challenge;
  const funded = summary.challenge.isFunded;
  const nextHigh = calendar && !calendarError ? nextHighImpactEvent(calendar.events, { usOnly: true, now }) : null;
  const hasTrades = ready && journal.closedTrades > 0;

  return <main className={styles.page}>
    {error && <p className={styles.error} role="alert"><span>{error}</span><button type="button" onClick={() => setRetry((previous) => previous + 1)}>Retry</button></p>}
    <section className={styles.results} aria-label="Trading results">
      <div className={styles.toolbar}>
        <div><h2>Trading results</h2><p>All journal accounts · Closed trades · ET</p></div>
        <div className={styles.periods} role="group" aria-label="Trading results period">
          {EQUITY_PERIODS.map((value) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{periodLabels[value]}</button>)}
        </div>
      </div>
      <div className={styles.metrics} aria-label="Period statistics" aria-busy={loading}>
        <article className={styles.metric}>
          <span>Net P&amp;L</span>
          <strong className={ready ? tone(journal.netPnl) : styles.neutral}>{ready ? signed(journal.netPnl) : "—"}</strong>
          <small>After fees</small>
          <Trend values={hasTrades ? results.equity : []} color={tone(journal.netPnl)} label="Cumulative realized net P&L by closed trade" />
        </article>
        <article className={styles.metric}>
          <span>Max drawdown</span>
          <strong className={hasTrades && drawdown.maxDrawdown > 0 ? styles.negative : styles.neutral}>{hasTrades ? money.format(drawdown.maxDrawdown ? -drawdown.maxDrawdown : 0) : "—"}</strong>
          <small>Realized peak to trough</small>
          <Trend values={hasTrades ? drawdown.values : []} color={drawdown.maxDrawdown > 0 ? styles.negative : styles.neutral} label="Realized drawdown from period equity peaks" />
        </article>
        <article className={styles.metric}>
          <span>Win rate</span>
          <strong>{ready && journal.winRate != null ? `${journal.winRate}%` : "—"}</strong>
          <small>{ready ? `${journal.wins}W · ${journal.losses}L · ${journal.breakeven}BE` : "—"}</small>
          {ready && decided > 0 && <div className={styles.winBar} role="img" aria-label={`${journal.wins} wins, ${journal.losses} losses; excludes breakeven`}>
            <i style={{ flex: journal.wins }} /><i style={{ flex: journal.losses }} />
          </div>}
        </article>
        <article className={styles.metric}>
          <span>Profit factor</span>
          <strong>{!ready || journal.profitFactor == null ? "—" : journal.profitFactor === Infinity ? "∞" : number.format(journal.profitFactor)}</strong>
          <small>Net wins / net losses</small>
        </article>
        <article className={styles.metric}>
          <span>Trades</span>
          <strong>{ready ? journal.closedTrades : "—"}</strong>
          <small>{ready ? `${results.longCount} long · ${results.shortCount} short` : "—"}</small>
        </article>
        <article className={styles.metric}>
          <span>Avg trade</span>
          <strong className={ready ? tone(performance.expectancy) : styles.neutral}>{ready && performance.expectancy != null ? signed(performance.expectancy) : "—"}</strong>
          <small>Win {ready ? amount(performance.averageWin) : "—"} · Loss {ready ? amount(performance.averageLoss) : "—"}</small>
        </article>
      </div>
      <details className={styles.equity}>
        <summary>Equity curve</summary>
        {ready ? <EquityHistory points={performance.equityCurve} values={results.equity} color={tone(journal.netPnl)} /> : <p className={styles.empty}>{loading ? "Loading results…" : "Results unavailable."}</p>}
      </details>
    </section>

    <section className={styles.columns}>
      <article className={styles.panel}>
        <header className={styles.panelHeader}><div><h2>Recent trades</h2><small>Latest closed trades · selected period</small></div><Link href="/journal/trades">Trade history →</Link></header>
        {error ? <p className={styles.empty}>Trade data unavailable.</p> : <DashboardRecentTrades key={period} trades={results.closed} challenges={data?.challenges ?? []} loading={loading} />}
        {ready && hasTrades && <div className={styles.tradeFacts}>
          <div><span>Best trade</span><strong className={tone(performance.bestTrade)}>{amount(performance.bestTrade)}</strong></div>
          <div><span>Worst trade</span><strong className={tone(performance.worstTrade)}>{amount(performance.worstTrade)}</strong></div>
          {journal.averageR != null && <div><span>Average R</span><strong>{number.format(journal.averageR)}R</strong></div>}
        </div>}
      </article>
      <article className={styles.panel}>
        <header className={styles.panelHeader}><div><h2>Prop account</h2><small>Current account · not period-filtered</small></div><Link href="/challenges">Accounts →</Link></header>
        {!ready ? <p className={styles.empty}>{loading ? "Loading account…" : "Account data unavailable."}</p> : challenge ? <>
          <div className={styles.accountHeading}>
            <div><strong>{challenge.name}</strong><small>{challenge.propFirm} · {challenge.status.replaceAll("_", " ")}</small></div>
            <div><span>Balance</span><b>{money.format(challenge.currentBalance)}</b><small className={tone(summary.challenge.pnl)}>{signed(summary.challenge.pnl)} from start</small></div>
          </div>
          <div className={styles.accountFacts}>
            <div><span>{funded ? "Payout available" : "Target remaining"}</span><strong>{money.format(funded ? summary.challenge.payoutAvailable : summary.challenge.targetRemaining)}</strong></div>
            <div><span>Drawdown buffer</span><strong>{money.format(summary.challenge.remainingDrawdown)}</strong></div>
            <div><span>Drawdown floor</span><strong>{money.format(summary.challenge.drawdownFloor)}</strong></div>
            {funded ? <div><span>Estimated payout</span><strong>{money.format(summary.challenge.estimatedPayout)}</strong></div> : summary.challenge.remainingDailyLoss != null && <div><span>Firm daily allowance</span><strong>{money.format(summary.challenge.remainingDailyLoss)}</strong></div>}
          </div>
          <div className={styles.progressLabel}><span>{funded ? summary.challenge.payoutEligible ? "Payout eligible" : "Payout readiness" : "Profit target progress"}</span><strong>{number.format(funded ? summary.challenge.payoutReadinessPct : summary.challenge.targetProgressPct)}%</strong></div>
          <div className={styles.progress} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, funded ? summary.challenge.payoutReadinessPct : summary.challenge.targetProgressPct))}%` }} /></div>
        </> : <div className={styles.empty}><p>No prop account configured.</p><Link href="/challenges">Add account →</Link></div>}
      </article>
    </section>

    <section className={styles.columns}>
      <article className={styles.panel}>
        <header className={styles.panelHeader}><div><h2>Real money</h2><small>All time · actual cash flow</small></div><Link href="/ledger">Ledger →</Link></header>
        {ready ? <div className={styles.cash}>
          <div><span>Net cash flow</span><strong className={tone(summary.ledger.netCashFlow)}>{signed(summary.ledger.netCashFlow)}</strong></div>
          <div><span>Paid</span><strong>{money.format(summary.ledger.totalExpenses)}</strong></div>
          <div><span>Received</span><strong>{money.format(summary.ledger.totalIncome)}</strong></div>
          <div><span>Payouts</span><strong>{money.format(summary.ledger.payouts)}</strong></div>
        </div> : <p className={styles.empty}>{loading ? "Loading cash flow…" : "Cash flow unavailable."}</p>}
      </article>
      <article className={styles.panel}>
        <header className={styles.panelHeader}><div><h2>Next USD news</h2><small>High-impact calendar events</small></div><Link href="/economic-calendar">Calendar →</Link></header>
        {calendarError ? <p className={styles.empty}>Calendar unavailable.</p> : !calendar ? <p className={styles.empty}>Loading news…</p> : <>
          {calendar.stale && <p className={styles.cached}>Cached calendar · check for updates</p>}
          {nextHigh ? <div className={styles.news}><div><strong>{nextHigh.title}</strong><small suppressHydrationWarning>{eventEt.format(new Date(nextHigh.date))} ET</small></div><span suppressHydrationWarning>{countdownText(nextHigh.date, now)}</span></div> : <p className={styles.empty}>No upcoming high-impact event in the loaded range.</p>}
        </>}
      </article>
    </section>
  </main>;
}
