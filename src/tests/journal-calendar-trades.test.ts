import { describe, expect, it } from "vitest";
import { dashboardPeriodResults } from "@/lib/dashboard/equity-period";
import { buildJournalCalendar, sumCalendarCents } from "@/lib/journal/calendar";
import { filterCalendarTrades } from "@/lib/journal/calendar-trades";
import type { TradeApiModel } from "@/lib/journal/types";

function trade(id: string, closedAt: string, netPnl: number, overrides: Partial<TradeApiModel> = {}): TradeApiModel {
  return {
    id, closedAt, netPnl, openedAt: "2026-11-29T00:00:00Z", challengeId: "prop-a",
    tradingAccountId: null, instrument: "MNQ", direction: "LONG", status: "CLOSED",
    entryPrice: 19000, exitPrice: 19001, contracts: 1, commissionFees: 2, grossPnl: netPnl + 2,
    stopPrice: null, targetPrice: null, initialRisk: null, rMultiple: null, setup: null, tags: [], notes: null,
    outcome: netPnl > 0 ? "WIN" : netPnl < 0 ? "LOSS" : "BREAKEVEN",
    createdAt: closedAt, updatedAt: closedAt, ...overrides,
  };
}

const trades = [
  trade("one", "2026-12-01T05:00:00Z", 100, { notes: "Retest", instrument: "NQ" }),
  trade("two", "2026-12-01T05:01:00Z", -20, { notes: "Slippage", direction: "SHORT" }),
  trade("three", "2026-12-03T14:00:00Z", 25, { setup: "Range" }),
  trade("other-account", "2026-12-03T14:01:00Z", 999, { challengeId: "prop-b" }),
  trade("other-month-et", "2026-12-01T04:59:59Z", 1000),
  trade("legacy-open", "2026-12-03T14:00:00Z", 200, { status: "OPEN", closedAt: null }),
];
const all = { instrument: "ALL", outcome: "ALL", query: "" };

describe("Journal calendar and compact trade list", () => {
  it("uses the exact account/month calendar scope for dashboard metric cards and trends", () => {
    const calendar = buildJournalCalendar(trades, "2026-12", "prop-a");
    const results = dashboardPeriodResults(calendar.monthTrades, "Month", "2026-12-01");
    expect(results.journal.netPnl * 100).toBe(calendar.netCents);
    expect(results.journal.closedTrades).toBe(3);
    expect(results.equity).toEqual([0, 100, 80, 105]);
    expect(results.drawdown.maxDrawdown).toBe(20);
    expect(results.longCount).toBe(2);
    expect(results.shortCount).toBe(1);
    expect(filterCalendarTrades(calendar.monthTrades, all).map((row) => row.id)).toEqual(["three", "two", "one"]);
  });

  it("filters and sorts the list without mutating the selected month or day totals", () => {
    const calendar = buildJournalCalendar(trades, "2026-12", "prop-a");
    const month = calendar.monthTrades;
    const originalIds = month.map((row) => row.id);
    const day = calendar.days[0].trades;
    expect(filterCalendarTrades(day, { ...all, instrument: "NQ" }).map((row) => row.id)).toEqual(["one"]);
    expect(filterCalendarTrades(month, { ...all, outcome: "LOSS", query: " SLIPPAGE " }).map((row) => row.id)).toEqual(["two"]);
    expect(filterCalendarTrades(month, { ...all, query: "range" }).map((row) => row.id)).toEqual(["three"]);
    expect(filterCalendarTrades(month, { ...all, outcome: "WIN", query: "short" })).toEqual([]);
    expect(sumCalendarCents(day)).toBe(8000);
    expect(calendar.netCents).toBe(10500);
    expect(month.map((row) => row.id)).toEqual(originalIds);
  });

  it("supports empty scopes and searching updated notes without altering P&L", () => {
    const edited = trades.map((row) => row.id === "one" ? { ...row, notes: "New observation" } : row);
    const calendar = buildJournalCalendar(edited, "2026-12", "prop-a");
    expect(filterCalendarTrades(calendar.monthTrades, { ...all, query: "NEW OBSERVATION" }).map((row) => row.id)).toEqual(["one"]);
    expect(calendar.netCents).toBe(10500);
    expect(filterCalendarTrades(buildJournalCalendar(edited, "2027-01", "prop-a").monthTrades, all)).toEqual([]);
  });
});
