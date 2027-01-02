"use client";

import { useId } from "react";
import { sampleTrend, type dashboardPeriodResults } from "@/lib/dashboard/equity-period";
import styles from "./DashboardOverview.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function tone(value: number | null) {
  return value == null || value === 0 ? styles.neutral : value > 0 ? styles.positive : styles.negative;
}
function signed(value: number) { return value > 0 ? "+" + money.format(value) : money.format(value); }
function amount(value: number | null) { return value == null ? "—" : money.format(value); }

export function geometry(values: number[], width: number, height: number, padding: number) {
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

export function TradingMetricCards({ results, ready, loading = false, label = "Period statistics" }: {
  results: ReturnType<typeof dashboardPeriodResults>;
  ready: boolean;
  loading?: boolean;
  label?: string;
}) {
  const { journal, performance, drawdown } = results;
  const decided = journal.wins + journal.losses;
  const hasTrades = ready && journal.closedTrades > 0;
  return (
    <div className={styles.metrics} aria-label={label} aria-busy={loading}>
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
  );
}
