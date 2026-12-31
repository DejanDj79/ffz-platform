import { describe, expect, it } from "vitest";
import { accountOptions, buildJournalCalendar, calendarScopeHref, calendarTradeDate, defaultCalendarDay, matchesCalendarScope, shiftCalendarMonth, validCalendarMonth } from "@/lib/journal/calendar";
import type { TradeApiModel } from "@/lib/journal/types";

function trade(id: string, closedAt: string | null, netPnl: number | null, challengeId: string | null = null): TradeApiModel {
  return { id, closedAt, netPnl, challengeId, openedAt: "2026-11-30T18:00:00Z", status: closedAt ? "CLOSED" : "OPEN" } as TradeApiModel;
}

describe("monthly journal calendar", () => {
  it("groups by the closed date in New York, not browser time or entry date", () => {
    expect(calendarTradeDate(trade("a", "2026-12-01T04:59:59Z", 1))).toBe("2026-11-30");
    expect(calendarTradeDate(trade("b", "2026-12-01T05:00:00Z", 1))).toBe("2026-12-01");
    expect(calendarTradeDate(trade("summer", "2026-07-01T04:00:00Z", 1))).toBe("2026-07-01");
    expect(calendarTradeDate(trade("dst", "2026-03-09T03:59:00Z", 1))).toBe("2026-03-08");
  });
  it("uses Monday to Sunday, excludes adjacent months and sums exact cents", () => {
    const trades = [trade("before", "2026-12-01T03:00:00Z", 100), trade("one", "2026-12-01T18:00:00Z", 540.12), trade("two", "2026-12-07T19:00:00Z", -112.34), trade("three", "2026-12-07T18:00:00Z", 12.34), trade("after", "2027-01-01T05:00:00Z", 999)];
    const calendar = buildJournalCalendar(trades, "2026-12");
    expect(calendar.days).toHaveLength(31);
    expect(calendar.weeks).toHaveLength(5);
    expect(calendar.weeks[0].days[0]).toBeNull();
    expect(calendar.weeks[0].days[1]?.date).toBe("2026-12-01");
    expect(calendar.weeks[0].netCents).toBe(54012);
    expect(calendar.weeks[1].netCents).toBe(-10000);
    expect(calendar.weeks[1].days[0]?.trades.map(({ id }) => id)).toEqual(["two", "three"]);
    expect(calendar.netCents).toBe(44012);
    expect(calendar.weeks.reduce((sum, week) => sum + week.netCents, 0)).toBe(calendar.netCents);
    expect(calendar.monthTrades).toHaveLength(3);
  });
  it("distinguishes no activity from zero P&L; ignores incomplete and invalid trades", () => {
    const calendar = buildJournalCalendar([
      trade("win", "2026-12-01T20:00:00Z", .1), trade("loss", "2026-12-01T21:00:00Z", -.1),
      trade("incomplete", null, 12), trade("invalid", "bad", 12), trade("missing", "2026-12-02T20:00:00Z", null),
      trade("nan", "2026-12-02T20:00:00Z", NaN),
    ], "2026-12");
    expect(calendar.days[0]).toMatchObject({ netCents: 0 });
    expect(calendar.days[0].trades).toHaveLength(2);
    expect(calendar.days[1].trades).toHaveLength(0);
    expect(calendar.monthTrades).toHaveLength(2);
    expect(defaultCalendarDay(calendar.days, "2026-12-31")).toBe("2026-12-01");
  });
  it("supports challenge accounts, no challenge, and unfiltered legacy history", () => {
    const trades = [trade("a", "2026-12-01T20:00:00Z", 100, "active"), trade("b", "2026-12-01T20:00:00Z", -50), trade("c", "2026-12-01T20:00:00Z", 5, "archived"), trade("open", null, null)];
    expect(buildJournalCalendar(trades, "2026-12", "active").netCents).toBe(10000);
    expect(buildJournalCalendar(trades, "2026-12", "NONE").netCents).toBe(-5000);
    expect(buildJournalCalendar(trades, "2026-12").netCents).toBe(5500);
    expect(matchesCalendarScope(trades[3], "", "NONE")).toBe(true);
    expect(matchesCalendarScope(trades[3], "2026-12", "NONE")).toBe(false);
    expect(accountOptions([{ id: "active", name: "Active" }], trades).map(({ id }) => id)).toEqual(["active", "archived"]);
  });
  it("handles leap years, six-week months and year navigation", () => {
    expect(buildJournalCalendar([], "2024-02").days).toHaveLength(29);
    expect(buildJournalCalendar([], "2026-08").weeks).toHaveLength(6);
    expect(shiftCalendarMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftCalendarMonth("2026-01", -1)).toBe("2025-12");
    expect(validCalendarMonth("2026-13")).toBe(false);
    expect(validCalendarMonth("2026-00")).toBe(false);
    expect(defaultCalendarDay(buildJournalCalendar([], "2026-12").days, "2026-12-31")).toBe("2026-12-31");
    expect(defaultCalendarDay(buildJournalCalendar([], "2026-11").days, "2026-12-31")).toBe("2026-11-01");
    expect(calendarScopeHref("/journal/trades", "2026-12", "id+1")).toBe("/journal/trades?month=2026-12&account=id%2B1");
  });
});
