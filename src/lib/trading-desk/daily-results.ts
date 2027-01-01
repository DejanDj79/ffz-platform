import { calendarTradeDate, matchesCalendarScope, sumCalendarCents } from "@/lib/journal/calendar";
import { marketDateKey } from "@/lib/journal/market-time";
import { calculateJournalStats } from "@/lib/journal/stats";
import type { TradeApiModel } from "@/lib/journal/types";

/** Realized results, using the same date and account scope as Journal Calendar. */
export function tradingDeskResults(trades: TradeApiModel[], now: Date, account: string) {
  const day = marketDateKey(now);
  const closed = trades.filter((trade) =>
    calendarTradeDate(trade) === day &&
    matchesCalendarScope(trade, "", account) &&
    trade.netPnl != null && Number.isFinite(trade.netPnl));
  const stats = calculateJournalStats(closed);
  const groups = new Map<string, TradeApiModel[]>();
  for (const trade of closed) {
    const group = groups.get(trade.instrument) ?? [];
    group.push(trade);
    groups.set(trade.instrument, group);
  }
  return {
    day, closed, stats, netCents: sumCalendarCents(closed),
    instruments: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([instrument, rows]) => ({
      instrument, count: rows.length, contracts: rows.reduce((sum, row) => sum + row.contracts, 0),
      netCents: sumCalendarCents(rows),
    })),
  };
}
