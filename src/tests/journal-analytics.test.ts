import { describe, expect, it } from "vitest";
import {
  calculateJournalAnalytics,
  filterTradesForAnalytics,
  type JournalAnalyticsFilters,
} from "@/lib/journal/analytics";
import { dashboardPeriodResults } from "@/lib/dashboard/equity-period";
import { buildJournalCalendar } from "@/lib/journal/calendar";
import { calculateSetupTimeOfDayBreakdown } from "@/lib/journal/setup-analytics";
import type { TradeApiModel } from "@/lib/journal/types";

function trade(
  overrides: Partial<TradeApiModel> = {},
): TradeApiModel {
  return {
    id: crypto.randomUUID(),
    challengeId: "challenge-1",
    tradingAccountId: null,
    instrument: "MNQ",
    direction: "LONG",
    status: "CLOSED",
    openedAt: "2026-08-31T14:00:00.000Z",
    closedAt: "2026-08-31T14:05:00.000Z",
    entryPrice: 20000,
    stopPrice: 19990,
    targetPrice: 20020,
    exitPrice: 20020,
    contracts: 1,
    commissionFees: 0,
    grossPnl: 40,
    netPnl: 40,
    initialRisk: 20,
    rMultiple: 2,
    outcome: "WIN",
    setup: "ORB",
    tags: ["A+", "trend"],
    notes: null,
    createdAt: "2026-08-31T14:06:00.000Z",
    updatedAt: "2026-08-31T14:06:00.000Z",
    ...overrides,
  };
}

const allFilters: JournalAnalyticsFilters = {
  period: "ALL",
  instrument: "ALL",
  direction: "ALL",
  challengeId: "ALL",
};

describe("journal analytics", () => {
  it("calculates core performance and streak metrics", () => {
    const trades = [
      trade({ netPnl: 40, outcome: "WIN", rMultiple: 2 }),
      trade({
        openedAt: "2026-09-01T14:00:00.000Z",
        closedAt: "2026-09-01T14:05:00.000Z",
        netPnl: 60,
        outcome: "WIN",
        rMultiple: 3,
      }),
      trade({
        openedAt: "2026-09-02T14:00:00.000Z",
        closedAt: "2026-09-02T14:05:00.000Z",
        netPnl: -25,
        outcome: "LOSS",
        rMultiple: -1,
      }),
      trade({
        openedAt: "2026-09-02T15:00:00.000Z",
        closedAt: "2026-09-02T15:05:00.000Z",
        netPnl: -15,
        outcome: "LOSS",
        rMultiple: -0.75,
      }),
    ];

    const analytics = calculateJournalAnalytics(
      trades,
      allFilters,
      new Date("2026-09-02T18:00:00.000Z"),
    );

    expect(analytics.netPnl).toBe(60);
    expect(analytics.winRate).toBe(50);
    expect(analytics.profitFactor).toBe(2.5);
    expect(analytics.expectancy).toBe(15);
    expect(analytics.averageWin).toBe(50);
    expect(analytics.averageLoss).toBe(-20);
    expect(analytics.bestTrade).toBe(60);
    expect(analytics.worstTrade).toBe(-25);
    expect(analytics.maxWinStreak).toBe(2);
    expect(analytics.maxLossStreak).toBe(2);
    expect(analytics.equityCurve.at(-1)?.cumulativePnl).toBe(60);
    expect(analytics.dailyPnl).toHaveLength(3);
  });

  it("starts the equity curve at zero so a single losing trade is visible", () => {
    const analytics = calculateJournalAnalytics(
      [
        trade({
          netPnl: -75,
          grossPnl: -75,
          outcome: "LOSS",
          rMultiple: -1,
        }),
      ],
      allFilters,
    );

    expect(analytics.equityCurve).toHaveLength(2);
    expect(analytics.equityCurve[0].cumulativePnl).toBe(0);
    expect(analytics.equityCurve[1].cumulativePnl).toBe(-75);
  });

  it("builds setup, tag and direction breakdowns", () => {
    const analytics = calculateJournalAnalytics(
      [
        trade(),
        trade({
          direction: "SHORT",
          setup: "Reversal",
          tags: ["A+"],
          netPnl: -20,
          outcome: "LOSS",
          rMultiple: -1,
        }),
      ],
      allFilters,
    );

    expect(analytics.bySetup.map((row) => row.label)).toEqual(
      expect.arrayContaining(["ORB", "Reversal"]),
    );
    expect(analytics.byTag.find((row) => row.label === "A+")?.trades).toBe(2);
    expect(analytics.byDirection.find((row) => row.label === "LONG")?.trades).toBe(1);
    expect(analytics.byDirection.find((row) => row.label === "SHORT")?.trades).toBe(1);
  });

  it("filters by recent period, instrument and challenge", () => {
    const trades = [
      trade({
        instrument: "MNQ",
        challengeId: "challenge-1",
        closedAt: "2026-09-01T12:00:00.000Z",
      }),
      trade({
        instrument: "MES",
        challengeId: null,
        closedAt: "2026-07-01T12:00:00.000Z",
      }),
    ];

    expect(
      filterTradesForAnalytics(
        trades,
        {
          period: "30D",
          instrument: "MNQ",
          direction: "ALL",
          challengeId: "challenge-1",
        },
        new Date("2026-09-02T12:00:00.000Z"),
      ),
    ).toHaveLength(1);

    expect(
      filterTradesForAnalytics(
        trades,
        {
          period: "ALL",
          instrument: "ALL",
          direction: "ALL",
          challengeId: "NONE",
        },
      ),
    ).toHaveLength(1);
  });
});

describe("Slate analytics scope and duration", () => {
  it("matches the Journal and Dashboard at New York month boundaries, excluding invalid closed trades", () => {
    const input = [
      trade({ id: "previous", closedAt: "2026-12-01T04:59:59Z", netPnl: 90 }),
      trade({ id: "month-win", openedAt: "2026-12-01T04:59:59Z", closedAt: "2026-12-01T05:00:00Z", netPnl: 120 }),
      trade({ id: "month-loss", openedAt: "2026-12-02T13:59:00Z", closedAt: "2026-12-02T14:00:00Z", netPnl: -30, outcome: "LOSS", direction: "SHORT" }),
      trade({ id: "other-account", closedAt: "2026-12-02T14:00:00Z", netPnl: 500, challengeId: null }),
      trade({ id: "incomplete", status: "CLOSED", closedAt: null, netPnl: 200 }),
      trade({ id: "bad-date", closedAt: "invalid", netPnl: 200 }),
      trade({ id: "missing-pnl", closedAt: "2026-12-02T14:00:00Z", netPnl: null }),
      trade({ id: "open", status: "OPEN", closedAt: "2026-12-02T14:00:00Z", netPnl: 120 }),
    ];
    const filters: JournalAnalyticsFilters = { ...allFilters, period: "MONTH", month: "2026-12", challengeId: "challenge-1" };
    const analysis = calculateJournalAnalytics(input, filters, new Date("2027-01-02T15:00:00Z"));
    const calendar = buildJournalCalendar(input, "2026-12", "challenge-1");
    const results = dashboardPeriodResults(analysis.closedTrades, "All", "2027-01-02");
    expect(analysis.closedTrades.map((item) => item.id)).toEqual(["month-win", "month-loss"]);
    expect(analysis.netPnl * 100).toBe(calendar.netCents);
    expect(results.journal.netPnl).toBe(90);
    expect(results.equity).toEqual([0, 120, 90]);
    expect(results.drawdown.maxDrawdown).toBe(30);
    expect(analysis.byWeekday.map((row) => row.label)).toEqual(["Tuesday", "Wednesday"]);
    expect(analysis.dailyPnl.map((row) => row.date)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("uses completed New York calendar days for the last 30 and 90 days and YTD", () => {
    const input = [
      trade({ id: "outside-30", closedAt: "2026-12-04T04:59:59Z" }),
      trade({ id: "start-30", closedAt: "2026-12-04T05:00:00Z" }),
      trade({ id: "start-year", closedAt: "2027-01-01T05:00:00Z" }),
      trade({ id: "today", closedAt: "2027-01-03T04:59:59Z" }),
      trade({ id: "tomorrow", closedAt: "2027-01-03T05:00:00Z" }),
      trade({ id: "old", closedAt: "2026-10-03T03:59:59Z" }),
    ];
    const now = new Date("2027-01-02T15:00:00Z");
    const ids = (period: JournalAnalyticsFilters["period"]) => filterTradesForAnalytics(input, { ...allFilters, period }, now).map((item) => item.id);
    expect(ids("30D")).toEqual(["start-30", "start-year", "today"]);
    expect(ids("90D")).toEqual(["outside-30", "start-30", "start-year", "today"]);
    expect(ids("YTD")).toEqual(["start-year", "today"]);
  });

  it("uses ET weekday for closes across midnight and entry time for session grouping", () => {
    const input = [
      trade({ openedAt: "2026-12-06T23:59:00Z", closedAt: "2026-12-07T00:00:00Z", netPnl: 40 }),
      trade({ openedAt: "2026-12-07T14:29:59Z", closedAt: "2026-12-07T14:30:01Z", netPnl: 10 }),
      trade({ openedAt: "2026-12-07T14:30:00Z", closedAt: "2026-12-07T14:31:00Z", netPnl: -20, outcome: "LOSS" }),
    ];
    const analysis = calculateJournalAnalytics(input, allFilters);
    expect(analysis.byWeekday.map((row) => [row.label, row.netPnl])).toEqual([["Monday", -10], ["Sunday", 40]]);
    expect(calculateSetupTimeOfDayBreakdown(analysis.closedTrades).map((row) => [row.key, row.netPnl])).toEqual([["PRE", 10], ["OPEN", -20], ["AFTER", 40]]);
  });

  it("places scalps into nonoverlapping duration bands, preserves unknown durations and reconciles totals", () => {
    const openedAt = "2026-12-01T14:00:00Z";
    const input = [0, 29.999, 30, 59.999, 60, 119.999, 120, 299.999, 300, 899.999, 900].map((seconds, i) =>
      trade({ id: String(i), openedAt, closedAt: new Date(Date.parse(openedAt) + seconds * 1000).toISOString(), netPnl: i + 1 }));
    input.push(trade({ openedAt: "invalid", closedAt: openedAt, netPnl: -5, outcome: "LOSS" }));
    const analytics = calculateJournalAnalytics(input, allFilters);
    expect(analytics.byDuration.map((row) => [row.label, row.trades])).toEqual([
      ["Under 30s", 2], ["30s – <1m", 2], ["1m – <2m", 2], ["2m – <5m", 2], ["5m – <15m", 2], ["15m+", 1], ["Unknown duration", 1],
    ]);
    expect(analytics.byDuration.reduce((sum, row) => sum + row.trades, 0)).toBe(analytics.closedCount);
    expect(analytics.byDuration.reduce((sum, row) => sum + row.netPnl, 0)).toBe(analytics.netPnl);
  });
});
