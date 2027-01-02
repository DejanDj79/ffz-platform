import { calendarTradeDate } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import { calculateJournalStats } from "@/lib/journal/stats";
import type { TradeApiModel } from "@/lib/journal/types";
import { calculatePerformanceSummary } from "./summary";

export const EQUITY_PERIODS = ["Day", "Week", "Month", "All"] as const;
export type EquityPeriod = (typeof EQUITY_PERIODS)[number];

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** The same closed-trade date and New York calendar as Journal and Trading Desk. */
export function tradesForEquityPeriod(trades: TradeApiModel[], period: EquityPeriod, now: Date | string) {
  const day = typeof now === "string" ? now : marketDateKey(now);
  const monday = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(monday.getTime())) return [];
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const nextMonday = new Date(monday);
  nextMonday.setUTCDate(nextMonday.getUTCDate() + 7);
  const weekStart = dateKey(monday);
  const weekEnd = dateKey(nextMonday);
  return trades.filter((trade) => {
    const closedDay = calendarTradeDate(trade);
    if (!closedDay || trade.netPnl == null || !Number.isFinite(trade.netPnl)) return false;
    if (period === "All") return true;
    if (period === "Day") return closedDay === day;
    if (period === "Month") return closedDay.slice(0, 7) === day.slice(0, 7);
    return closedDay >= weekStart && closedDay < weekEnd;
  });
}

/** Realized drawdown relative to the running peak of this period, including the zero baseline. */
export function realizedDrawdown(equity: number[]) {
  let peak = 0;
  let maxDrawdownCents = 0;
  const values = equity.map((value) => {
    const cents = Math.round(value * 100);
    peak = Math.max(peak, cents);
    const drawdown = peak - cents;
    maxDrawdownCents = Math.max(maxDrawdownCents, drawdown);
    return drawdown === 0 ? 0 : -drawdown / 100;
  });
  return { values, maxDrawdown: maxDrawdownCents / 100 };
}

export function dashboardPeriodResults(trades: TradeApiModel[], period: EquityPeriod, marketDay: string) {
  const closed = tradesForEquityPeriod(trades, period, marketDay);
  const journal = calculateJournalStats(closed);
  const performance = calculatePerformanceSummary(closed);
  const equity = performance.equityCurve.length ? [0, ...performance.equityCurve.map((point) => point.value)] : [];
  const drawdown = realizedDrawdown(equity);
  const longCount = closed.filter((trade) => trade.direction === "LONG").length;
  return { closed, journal, performance, equity, drawdown, longCount, shortCount: closed.length - longCount };
}

/** Retain first, last, and both local extremes of each bucket in trade order.
 * Bounded SVG complexity even for many thousands of scalps.
 */
export function sampleTrend(values: number[], bucketCount = 100) {
  if (values.length <= bucketCount * 2 + 2) return values.map((value, index) => ({ value, index }));
  const samples = [{ value: values[0], index: 0 }];
  const interior = values.length - 2;
  for (let bucket = 0; bucket < bucketCount; bucket++) {
    const start = 1 + Math.floor(bucket * interior / bucketCount);
    const end = 1 + Math.floor((bucket + 1) * interior / bucketCount);
    let min = start;
    let max = start;
    for (let i = start + 1; i < end; i++) {
      if (values[i] < values[min]) min = i;
      if (values[i] > values[max]) max = i;
    }
    for (const i of [...new Set([min, max])].sort((a, b) => a - b)) {
      samples.push({ value: values[i], index: i });
    }
  }
  samples.push({ value: values.at(-1)!, index: values.length - 1 });
  return samples;
}
