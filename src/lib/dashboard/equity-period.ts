import type { TradeApiModel } from "@/lib/journal/types";

export const EQUITY_PERIODS = ["Day", "Week", "Month", "All"] as const;
export type EquityPeriod = (typeof EQUITY_PERIODS)[number];

/** Match the Dashboard's local calendar. Weeks start on Monday.
 * The existing performance calculator continues to exclude open trades.
 */
export function tradesForEquityPeriod(trades: TradeApiModel[], period: EquityPeriod, now: Date) {
  if (period === "All") return trades;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === "Month") start.setDate(1);
  if (period === "Week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start);
  if (period === "Day") end.setDate(end.getDate() + 1);
  if (period === "Week") end.setDate(end.getDate() + 7);
  if (period === "Month") end.setMonth(end.getMonth() + 1);
  return trades.filter((trade) => {
    const date = new Date(trade.closedAt ?? trade.openedAt);
    return date >= start && date < end;
  });
}
