import { ALL_ACCOUNTS, calendarTradeDate, matchesCalendarScope, validCalendarMonth } from "./calendar";
import type { JournalInstrument, TradeApiModel } from "./types";

export type TradeReviewInstrumentFilter = "ALL" | JournalInstrument;

/** Review order follows the closed-trade calendar, including fast scalps and overlapping trades. */
export function selectTradeReviewTrades(
  trades: TradeApiModel[],
  instrument: TradeReviewInstrumentFilter = "ALL",
  month = "",
  account = ALL_ACCOUNTS,
) {
  return trades
    .filter((trade) =>
      calendarTradeDate(trade) != null &&
      matchesCalendarScope(trade, month, account) &&
      (instrument === "ALL" || trade.instrument === instrument),
    )
    .sort((a, b) =>
      Date.parse(b.closedAt!) - Date.parse(a.closedAt!) ||
      (Date.parse(b.openedAt) || 0) - (Date.parse(a.openedAt) || 0) ||
      a.id.localeCompare(b.id),
    );
}

export function reviewScopeHref(month: string, account: string, instrument: TradeReviewInstrumentFilter, tradeId?: string) {
  const params = new URLSearchParams();
  if (validCalendarMonth(month)) params.set("month", month);
  if (account !== ALL_ACCOUNTS) params.set("account", account);
  if (instrument !== "ALL") params.set("instrument", instrument);
  if (tradeId) params.set("trade", tradeId);
  return "/journal/review" + (params.size ? "?" + params.toString() : "");
}

export function tradeDurationMs(trade: TradeApiModel) {
  if (!trade.closedAt) return null;

  const opened = new Date(trade.openedAt).getTime();
  const closed = new Date(trade.closedAt).getTime();

  if (!Number.isFinite(opened) || !Number.isFinite(closed) || closed < opened) {
    return null;
  }

  return closed - opened;
}

const REVIEW_TIME_ET = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function formatReviewTimestamp(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return REVIEW_TIME_ET.format(new Date(value));
}

export function formatReviewDuration(trade: TradeApiModel) {
  const duration = tradeDurationMs(trade);
  if (duration == null) return "—";
  if (duration > 0 && duration < 1000) return "<1s";
  const seconds = Math.floor(duration / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainder = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes % 60}m ${remainder}s`;
  if (minutes > 0) return `${minutes}m ${remainder}s`;
  return `${seconds}s`;
}
