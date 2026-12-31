import { marketDateKey } from "./market-time";
import type { TradeApiModel } from "./types";

export const ALL_ACCOUNTS = "ALL";
export const NO_CHALLENGE = "NONE";

export function validCalendarMonth(value: string | null | undefined): value is string {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftCalendarMonth(month: string, delta: number) {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, number - 1 + delta, 1));
  const next = date.toISOString().slice(0, 7);
  return validCalendarMonth(next) ? next : month;
}

export function calendarTradeDate(trade: TradeApiModel): string | null {
  if (trade.status !== "CLOSED" || !trade.closedAt) return null;
  const date = marketDateKey(trade.closedAt);
  return date === "invalid" ? null : date;
}

export function matchesCalendarScope(trade: TradeApiModel, month: string, account: string) {
  return (account === ALL_ACCOUNTS || (trade.challengeId ?? NO_CHALLENGE) === account) &&
    (!month || calendarTradeDate(trade)?.startsWith(month + "-") === true);
}

export function accountOptions(challenges: { id: string; name: string }[], trades: TradeApiModel[]) {
  const options = challenges.map(({ id, name }) => ({ id, name }));
  const known = new Set(options.map(({ id }) => id));
  for (const trade of trades) {
    if (trade.challengeId && !known.has(trade.challengeId)) {
      known.add(trade.challengeId);
      options.push({ id: trade.challengeId, name: "Archived / unknown challenge" });
    }
  }
  return options;
}

export type CalendarDay = {
  date: string;
  trades: TradeApiModel[];
  netCents: number;
};

export function sumCalendarCents(trades: TradeApiModel[]) {
  return trades.reduce((sum, trade) => sum + Math.round((trade.netPnl ?? 0) * 100), 0);
}

/** Monday–Sunday weeks, containing only days in the requested month. */
export function buildJournalCalendar(trades: TradeApiModel[], month: string, account = ALL_ACCOUNTS) {
  if (!validCalendarMonth(month)) throw new Error("Invalid calendar month");
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const dayCount = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const groups = new Map<string, TradeApiModel[]>();
  const monthTrades = trades.filter((trade) => matchesCalendarScope(trade, month, account) &&
    trade.netPnl != null && Number.isFinite(trade.netPnl));
  for (const trade of monthTrades) {
    const key = calendarTradeDate(trade)!;
    const group = groups.get(key) ?? [];
    group.push(trade);
    groups.set(key, group);
  }
  const days: CalendarDay[] = Array.from({ length: dayCount }, (_, index) => {
    const date = month + "-" + String(index + 1).padStart(2, "0");
    const dayTrades = groups.get(date) ?? [];
    dayTrades.sort((a, b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!));
    return { date, trades: dayTrades, netCents: sumCalendarCents(dayTrades) };
  });
  const cells: (CalendarDay | null)[] = [...Array<null>(offset).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => {
    const days = cells.slice(index * 7, index * 7 + 7);
    return {
      days,
      netCents: days.reduce((sum, day) => sum + (day?.netCents ?? 0), 0),
      tradeCount: days.reduce((sum, day) => sum + (day?.trades.length ?? 0), 0),
    };
  });
  return { days, weeks, monthTrades, netCents: sumCalendarCents(monthTrades) };
}

export function defaultCalendarDay(days: CalendarDay[], today: string) {
  return [...days].reverse().find((day) => day.trades.length)?.date ??
    days.find((day) => day.date === today)?.date ?? days[0]?.date ?? "";
}

export function calendarScopeHref(path: string, month: string, account: string) {
  const params = new URLSearchParams();
  if (validCalendarMonth(month)) params.set("month", month);
  if (account !== ALL_ACCOUNTS) params.set("account", account);
  return params.size ? path + "?" + params.toString() : path;
}
