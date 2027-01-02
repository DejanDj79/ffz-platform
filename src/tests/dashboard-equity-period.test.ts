import { describe, expect, it } from "vitest";
import { dashboardPeriodResults, realizedDrawdown, sampleTrend, tradesForEquityPeriod } from "@/lib/dashboard/equity-period";
import { buildJournalCalendar } from "@/lib/journal/calendar";
import { tradingDeskResults } from "@/lib/trading-desk/daily-results";
import type { TradeApiModel } from "@/lib/journal/types";

function trade(id: string, closedAt: string, netPnl = 10, overrides: Partial<TradeApiModel> = {}): TradeApiModel {
  return {
    id, closedAt, netPnl, openedAt: "2026-08-28T14:00:00Z", challengeId: null, tradingAccountId: null, status: "CLOSED",
    instrument: "MNQ", direction: "LONG", entryPrice: 19000, exitPrice: 19001, stopPrice: null, targetPrice: null,
    contracts: 1, commissionFees: 0, grossPnl: netPnl, initialRisk: null, rMultiple: null, setup: null, tags: [], notes: null,
    outcome: netPnl > 0 ? "WIN" : netPnl < 0 ? "LOSS" : "BREAKEVEN", createdAt: closedAt, updatedAt: closedAt,
    ...overrides,
  };
}
const now = new Date("2026-09-02T15:00:00Z");
const trades = [
  trade("previous-week", "2026-08-31T03:59:59Z"),
  trade("monday", "2026-08-31T04:00:00Z"),
  trade("month-start", "2026-09-01T04:00:00Z"),
  trade("today", "2026-09-02T04:00:00Z"),
  trade("tomorrow", "2026-09-03T14:00:00Z"),
  trade("next-week", "2026-09-07T04:00:00Z"),
  trade("next-month", "2026-10-01T04:00:00Z"),
];

describe("dashboard equity period", () => {
  it("includes all realized trades for the all-time view", () => {
    expect(tradesForEquityPeriod(trades, "All", now)).toEqual(trades);
  });
  it("uses New York close dates rather than browser-local or UTC day", () => {
    expect(tradesForEquityPeriod(trades, "Day", now).map(t => t.id)).toEqual(["today"]);
    expect(tradesForEquityPeriod([
      trade("before-midnight", "2026-12-01T04:59:59Z"),
      trade("at-midnight", "2026-12-01T05:00:00Z"),
    ], "Day", new Date("2026-12-01T20:00:00Z")).map(t => t.id)).toEqual(["at-midnight"]);
  });
  it("uses a Monday-start week even across month boundaries", () => {
    expect(tradesForEquityPeriod(trades, "Week", now).map(t => t.id)).toEqual(["monday", "month-start", "today", "tomorrow"]);
  });
  it("uses ET month boundaries", () => {
    expect(tradesForEquityPeriod(trades, "Month", now).map(t => t.id)).toEqual(["month-start", "today", "tomorrow", "next-week"]);
  });
  it("excludes open, incomplete and invalid trades in every scope", () => {
    const invalid = [
      trade("open", "2026-09-02T14:00:00Z", 500, { status: "OPEN" }),
      trade("incomplete", "2026-09-02T14:00:00Z", 400, { closedAt: null }),
      trade("missing", "2026-09-02T14:00:00Z", 0, { netPnl: null }),
      trade("nan", "2026-09-02T14:00:00Z", NaN),
      trade("bad-date", "invalid", 100),
    ];
    expect(tradesForEquityPeriod(invalid, "All", now)).toEqual([]);
  });
  it("matches Journal Calendar and Trading Desk; all card values use the same period and real fees", () => {
    const input = [
      trade("win", "2026-09-02T05:00:00Z", 120.12, { grossPnl: 130.12, commissionFees: 10 }),
      trade("loss", "2026-09-02T05:01:00Z", -40.11, { instrument: "NQ", direction: "SHORT" }),
      trade("be", "2026-09-02T05:02:00Z", 0),
      trade("other", "2026-09-01T05:01:00Z", 90),
    ];
    const day = dashboardPeriodResults(input, "Day", "2026-09-02");
    expect(day.journal).toMatchObject({ closedTrades: 3, netPnl: 80.01, wins: 1, losses: 1, breakeven: 1, winRate: 50, profitFactor: 2.99 });
    expect(day.equity).toEqual([0, 120.12, 80.01, 80.01]);
    expect(day.drawdown).toEqual({ values: [0, 0, -40.11, -40.11], maxDrawdown: 40.11 });
    expect(day.performance.expectancy).toBe(26.67);
    expect([day.longCount, day.shortCount]).toEqual([2, 1]);
    expect(tradingDeskResults(input, now, "ALL").netCents).toBe(8001);
    const month = dashboardPeriodResults(input, "Month", "2026-09-02");
    expect(month.journal.netPnl * 100).toBeCloseTo(buildJournalCalendar(input, "2026-09").netCents, 8);
    expect(month.journal.closedTrades).toBe(4);
  });
  it("does not fabricate data for an empty period; distinguishes all wins, all losses and breakeven", () => {
    const empty = dashboardPeriodResults([], "Day", "2026-09-02");
    expect(empty.equity).toEqual([]);
    expect(empty.journal.profitFactor).toBeNull();
    expect(empty.performance.expectancy).toBeNull();
    const win = dashboardPeriodResults([trades[3]], "All", "2026-09-02");
    expect(win.journal.profitFactor).toBe(Infinity);
    expect(win.drawdown.maxDrawdown).toBe(0);
    const loss = dashboardPeriodResults([trade("loss", "2026-09-02T06:00:00Z", -10)], "All", "2026-09-02");
    expect(loss.journal.profitFactor).toBe(0);
    expect(loss.drawdown.maxDrawdown).toBe(10);
    const be = dashboardPeriodResults([trade("be", "2026-09-02T06:00:00Z", 0)], "All", "2026-09-02");
    expect(be.journal.winRate).toBeNull();
    expect(be.equity).toEqual([0, 0]);
  });
  it("calculates drawdown from the zero baseline in chronological order", () => {
    expect(realizedDrawdown([0, -10, 20, -15, 5])).toEqual({ values: [0, -10, 0, -35, -15], maxDrawdown: 35 });
  });
  it("bounds chart complexity, keeping exact peak, trough, chronological indexes and endpoints", () => {
    const values = Array.from({ length: 2000 }, (_, i) => i === 111 ? 500 : i === 112 ? -999 : i % 10);
    const samples = sampleTrend(values);
    expect(samples.length).toBeLessThanOrEqual(202);
    expect(samples[0]).toEqual({ index: 0, value: 0 });
    expect(samples.at(-1)).toEqual({ index: 1999, value: 9 });
    expect(samples).toContainEqual({ index: 111, value: 500 });
    expect(samples).toContainEqual({ index: 112, value: -999 });
    expect(samples.every((item, i) => !i || samples[i - 1].index < item.index)).toBe(true);
  });
});
