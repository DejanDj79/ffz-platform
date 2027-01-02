import { userTradeTags } from "./user-tags";
import type { TradeApiModel } from "./types";

export type CalendarTradeFilters = { instrument: string; outcome: string; query: string };

/** Filters apply only to the list, not the month/calendar totals. */
export function filterCalendarTrades(trades: TradeApiModel[], filters: CalendarTradeFilters) {
  const query = filters.query.trim().toLowerCase();
  return trades.filter((trade) => {
    if (filters.instrument !== "ALL" && trade.instrument !== filters.instrument) return false;
    if (filters.outcome !== "ALL" && trade.outcome !== filters.outcome) return false;
    if (!query) return true;
    return [trade.instrument, trade.direction, trade.setup ?? "", trade.notes ?? "", ...userTradeTags(trade.tags)]
      .some((value) => value.toLowerCase().includes(query));
  }).sort((a, b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!));
}
