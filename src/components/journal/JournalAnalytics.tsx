"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { geometry, TradingMetricCards } from "@/components/dashboard/TradingMetricCards";
import { ProFeatureGate } from "@/components/monetization/ProFeatureGate";
import { fetchChallenges } from "@/lib/challenges/api-client";
import type { Challenge } from "@/lib/challenges/types";
import { dashboardPeriodResults } from "@/lib/dashboard/equity-period";
import { calculateJournalAnalytics, type JournalAnalyticsFilters, type JournalAnalyticsPeriod, type JournalBreakdownRow } from "@/lib/journal/analytics";
import { fetchTrades, JOURNAL_TRADES_CHANGED_EVENT } from "@/lib/journal/api-client";
import { accountOptions, ALL_ACCOUNTS, NO_CHALLENGE, validCalendarMonth } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import { ALL_SETUPS, NO_SETUP, calculateSetupTimeOfDayBreakdown, filterTradesBySetup, setupOptionsFromTrades } from "@/lib/journal/setup-analytics";
import { JOURNAL_INSTRUMENTS, type TradeApiModel } from "@/lib/journal/types";
import styles from "./JournalAnalytics.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compactMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dateEt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

function signed(value: number | null) {
  return value == null ? "—" : (value > 0 ? "+" : "") + money.format(value);
}
function tone(value: number | null) {
  return value == null || value === 0 ? styles.neutral : value > 0 ? styles.positive : styles.negative;
}
function ratio(value: number | null) {
  return value == null ? "—" : value === Infinity ? "∞" : number.format(value);
}
function periodFromUrl(month: string | null, period: string | null): JournalAnalyticsPeriod {
  return validCalendarMonth(month) ? "MONTH" : period === "30D" || period === "90D" || period === "YTD" ? period : "ALL";
}
function scopeUrl(period: JournalAnalyticsPeriod, month: string, account: string) {
  const params = new URLSearchParams();
  if (period === "MONTH") params.set("month", month);
  else if (period !== "ALL") params.set("period", period);
  if (account !== ALL_ACCOUNTS) params.set("account", account);
  return "/journal/analytics" + (params.size ? "?" + params.toString() : "");
}

function PerformanceChart({ title, detail, values, dates, drawdown = false }: {
  title: string;
  detail: string;
  values: number[];
  dates: [string, string] | null;
  drawdown?: boolean;
}) {
  const last = values.at(-1) ?? null;
  const { path, area, zero, min, max } = geometry(values, 640, 172, 7);
  const chartColor = drawdown ? styles.negative : tone(last);
  return <article className={styles.panel}>
    <header className={styles.panelHeader}>
      <div><h2>{title}</h2><small>{detail}</small></div>
      {last != null && <strong className={tone(last)}>{signed(last)}</strong>}
    </header>
    {!values.length ? <p className={styles.empty}>No closed trades in this period.</p> : <>
      <div className={styles.chartPlot}>
        <svg className={chartColor} viewBox="0 0 640 172" preserveAspectRatio="none" role="img" aria-label={title + " by closed-trade sequence"}>
          {[7, 86, 165].map((y) => <line key={y} x1="7" x2="633" y1={y} y2={y} className={styles.gridLine} />)}
          <line x1="7" x2="633" y1={zero} y2={zero} className={styles.zeroLine} />
          <path d={area} fill="currentColor" opacity=".09" />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div className={styles.chartScale}>
          {[max, (max + min) / 2, min].map((value, index) => <span key={index}>{compactMoney.format(value)}</span>)}
        </div>
      </div>
      {dates && <div className={styles.chartDates}><span>{dates[0]}</span><span>{dates[1]}</span></div>}
    </>}
  </article>;
}

function Breakdown({ title, subtitle, rows, label = "Group", extra = false, selectedSetup, onSelectSetup }: {
  title: string;
  subtitle?: string;
  rows: JournalBreakdownRow[];
  label?: string;
  extra?: boolean;
  selectedSetup?: string;
  onSelectSetup?: (value: string) => void;
}) {
  const maxAbs = Math.max(1, ...rows.map((row) => Math.abs(row.netPnl)));
  const hasR = extra && rows.some((row) => row.averageR != null);
  return <article className={styles.panel}>
    <header className={styles.panelHeader}><div><h2>{title}</h2>{subtitle && <small>{subtitle}</small>}</div></header>
    {!rows.length ? <p className={styles.empty}>No trades in this breakdown.</p> : <div className={styles.tableScroll} tabIndex={0} aria-label={title + " table"}>
      <table className={styles.breakdownTable}>
        <thead><tr><th>{label}</th><th>Trades</th><th>Win %</th><th>Avg trade</th>{extra && <th>PF</th>}{hasR && <th>Avg R</th>}<th>Net P&amp;L</th>{onSelectSetup && <th><span className={styles.srOnly}>Filter</span></th>}</tr></thead>
        <tbody>{rows.map((row) => {
          const barWidth = Math.abs(row.netPnl) / maxAbs * 50;
          const selected = selectedSetup === row.key;
          return <tr key={row.key} className={selected ? styles.selectedRow : undefined}>
            <td>{row.label === "LONG" ? "Long" : row.label === "SHORT" ? "Short" : row.label === NO_SETUP ? "No setup" : row.label}</td>
            <td>{row.trades}</td><td>{row.winRate == null ? "—" : row.winRate + "%"}</td>
            <td className={tone(row.averagePnl)}>{signed(row.averagePnl)}</td>
            {extra && <td>{ratio(row.profitFactor)}</td>}
            {hasR && <td>{row.averageR == null ? "—" : number.format(row.averageR) + "R"}</td>}
            <td className={tone(row.netPnl)}>
              <span className={styles.rowPnl}>{signed(row.netPnl)}</span>
              <span className={styles.barTrack} aria-hidden="true"><i style={{ width: barWidth + "%", left: (row.netPnl < 0 ? 50 - barWidth : 50) + "%" }} /></span>
            </td>
            {onSelectSetup && <td><button type="button" className={styles.textButton} aria-pressed={selected} onClick={() => onSelectSetup(selected ? ALL_SETUPS : row.key)}>{selected ? "Clear" : "View"}</button></td>}
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </article>;
}

type AnalyticsData = { trades: TradeApiModel[]; challenges: Challenge[] };

export function JournalAnalytics({ advanced = true }: { advanced?: boolean }) {
  const params = useSearchParams();
  const marketDay = marketDateKey(new Date());
  const currentMonth = marketDay.slice(0, 7);
  const rawMonth = params.get("month");
  const month = validCalendarMonth(rawMonth) ? rawMonth : currentMonth;
  const period = periodFromUrl(rawMonth, params.get("period"));
  const account = params.get("account") || ALL_ACCOUNTS;
  const [instrument, setInstrument] = useState<JournalAnalyticsFilters["instrument"]>("ALL");
  const [direction, setDirection] = useState<JournalAnalyticsFilters["direction"]>("ALL");
  const [selectedSetup, setSelectedSetup] = useState(ALL_SETUPS);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all([fetchTrades(), fetchChallenges()]).then(([trades, challenges]) => {
      if (!cancelled) setData({ trades, challenges });
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load Journal Analytics.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [version]);
  useEffect(() => {
    const reload = () => setVersion((value) => value + 1);
    window.addEventListener(JOURNAL_TRADES_CHANGED_EVENT, reload);
    return () => window.removeEventListener(JOURNAL_TRADES_CHANGED_EVENT, reload);
  }, []);

  const filters = useMemo<JournalAnalyticsFilters>(() => ({ period, month, instrument, direction, challengeId: account }), [period, month, instrument, direction, account]);
  const accounts = useMemo(() => accountOptions(data?.challenges ?? [], data?.trades ?? []), [data]);
  const baseAnalytics = useMemo(() => calculateJournalAnalytics(data?.trades ?? [], filters), [data, filters, marketDay]);
  const setupOptions = useMemo(() => setupOptionsFromTrades(baseAnalytics.closedTrades), [baseAnalytics]);
  const setup = advanced ? selectedSetup : ALL_SETUPS;
  const analytics = useMemo(() => setup === ALL_SETUPS ? baseAnalytics : calculateJournalAnalytics(filterTradesBySetup(baseAnalytics.filteredTrades, setup), filters), [baseAnalytics, setup, filters]);
  const results = useMemo(() => dashboardPeriodResults(analytics.closedTrades, "All", marketDay), [analytics, marketDay]);
  const sessionRows = useMemo(() => advanced ? calculateSetupTimeOfDayBreakdown(analytics.closedTrades) : [], [advanced, analytics]);

  const ready = data != null && !loading && !error;
  const points = results.performance.equityCurve;
  const dates: [string, string] | null = points.length ? [dateEt.format(new Date(points[0].timestamp)), dateEt.format(new Date(points.at(-1)!.timestamp))] : null;
  const active = period !== "ALL" || account !== ALL_ACCOUNTS || instrument !== "ALL" || direction !== "ALL" || setup !== ALL_SETUPS;
  const showSetupFilter = advanced && (setup !== ALL_SETUPS || setupOptions.some((value) => value !== NO_SETUP));

  function changeScope(nextPeriod: JournalAnalyticsPeriod, nextMonth: string, nextAccount: string) {
    window.history.replaceState(null, "", scopeUrl(nextPeriod, nextMonth, nextAccount));
  }
  function resetFilters() {
    setInstrument("ALL");
    setDirection("ALL");
    setSelectedSetup(ALL_SETUPS);
    changeScope("ALL", currentMonth, ALL_ACCOUNTS);
  }

  return <main className={styles.page}>
    <div className={styles.filters}>
      <label><span>Period</span><select aria-label="Period" value={period} onChange={(event) => changeScope(event.target.value as JournalAnalyticsPeriod, month, account)}>
        <option value="ALL">All time</option><option value="MONTH">Month</option><option value="30D">Last 30 days</option><option value="90D">Last 90 days</option><option value="YTD">Year to date</option>
      </select></label>
      {period === "MONTH" && <label><span>Month (ET)</span><input aria-label="Month (ET)" type="month" value={month} onChange={(event) => { if (validCalendarMonth(event.target.value)) changeScope(period, event.target.value, account); }} /></label>}
      <label><span>Account</span><select aria-label="Account" value={account} onChange={(event) => changeScope(period, month, event.target.value)}>
        <option value={ALL_ACCOUNTS}>All accounts</option><option value={NO_CHALLENGE}>No challenge</option>
        {accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        {account !== ALL_ACCOUNTS && account !== NO_CHALLENGE && !accounts.some(({ id }) => id === account) && <option value={account}>Unknown challenge</option>}
      </select></label>
      <label><span>Instrument</span><select aria-label="Instrument" value={instrument} onChange={(event) => setInstrument(event.target.value as JournalAnalyticsFilters["instrument"])}>
        <option value="ALL">All instruments</option>{JOURNAL_INSTRUMENTS.map((symbol) => <option key={symbol} value={symbol}>{symbol}</option>)}
      </select></label>
      <label><span>Direction</span><select aria-label="Direction" value={direction} onChange={(event) => setDirection(event.target.value as JournalAnalyticsFilters["direction"])}>
        <option value="ALL">Long + Short</option><option value="LONG">Long</option><option value="SHORT">Short</option>
      </select></label>
      {showSetupFilter && <label><span>Setup</span><select aria-label="Setup" value={setup} onChange={(event) => setSelectedSetup(event.target.value)}>
        <option value={ALL_SETUPS}>All setups</option>
        {setupOptions.map((value) => <option key={value} value={value}>{value === NO_SETUP ? "No setup" : value}</option>)}
        {setup !== ALL_SETUPS && !setupOptions.includes(setup) && <option value={setup}>{setup === NO_SETUP ? "No setup" : setup}</option>}
      </select></label>}
      <button type="button" onClick={resetFilters} disabled={!active}>Clear</button>
    </div>
    {error && <div className={styles.error} role="alert"><span>{error}</span><button type="button" onClick={() => setVersion((value) => value + 1)}>Retry</button></div>}
    <section className={styles.metrics} aria-label="Trading results">
      <div className={styles.scopeLine}><span>Closed trades · Net of fees · New York time (ET)</span>{loading && <span role="status">Loading analytics…</span>}</div>
      <TradingMetricCards results={results} ready={ready} loading={loading} label="Filtered trading statistics" />
    </section>
    {ready && <>
      <section className={styles.chartGrid} aria-label="Performance curves">
        <PerformanceChart title="Equity curve" detail="Cumulative net P&L" values={results.equity} dates={dates} />
        <PerformanceChart title="Drawdown" detail="Realized drawdown · current value" values={results.drawdown.values} dates={dates} drawdown />
      </section>
      {advanced ? <>
        <section className={styles.breakdownGrid} aria-label="Performance breakdowns">
          <Breakdown title="Long vs short" label="Direction" rows={analytics.byDirection} />
          <Breakdown title="Instrument" label="Instrument" rows={analytics.byInstrument} />
          <Breakdown title="Time of day" subtitle="Entry time · New York (ET)" label="Entry time" rows={sessionRows} />
          <Breakdown title="Trade duration" subtitle="Elapsed entry to exit" label="Duration" rows={analytics.byDuration} />
          <Breakdown title="Day of week" subtitle="Closed trade date · ET" label="Day" rows={analytics.byWeekday} />
        </section>
        <details className={styles.additional}>
          <summary>Setup, tags and additional statistics</summary>
          <div className={styles.additionalBody}>
          <article className={styles.panel}>
            <header className={styles.panelHeader}><div><h2>Trade extremes</h2></div></header>
            <div className={styles.extremes}>
              <div><span>Best trade</span><strong className={tone(analytics.bestTrade)}>{signed(analytics.bestTrade)}</strong></div>
              <div><span>Worst trade</span><strong className={tone(analytics.worstTrade)}>{signed(analytics.worstTrade)}</strong></div>
              <div><span>Longest win streak</span><strong>{analytics.closedCount ? analytics.maxWinStreak : "—"}</strong></div>
              <div><span>Longest loss streak</span><strong>{analytics.closedCount ? analytics.maxLossStreak : "—"}</strong></div>
              {analytics.averageR != null && <div><span>Average R</span><strong>{number.format(analytics.averageR)}R</strong></div>}
            </div>
          </article>

            <Breakdown title="Setup comparison" subtitle="Compare all setups within the period and account filters" label="Setup" rows={baseAnalytics.bySetup} extra selectedSetup={setup} onSelectSetup={setSelectedSetup} />
            <Breakdown title="Tags" subtitle="Top 10 by trade count · multiple tags per trade possible" label="Tag" rows={analytics.byTag.slice(0, 10)} extra />
          </div>
        </details>
      </> : <ProFeatureGate compact title="Detailed trade analytics" description="Compare setups, entry time, instruments, direction, duration and weekdays with FFZ Pro." />}
    </>}
  </main>;
}
