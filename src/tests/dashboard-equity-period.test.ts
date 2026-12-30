import { describe, expect, it } from "vitest";
import { tradesForEquityPeriod } from "@/lib/dashboard/equity-period";
import type { TradeApiModel } from "@/lib/journal/types";

const now = new Date(2026, 8, 2, 12);
const at = (id: string, month: number, day: number, hour = 0) =>
  ({ id, closedAt: new Date(2026, month, day, hour).toISOString() }) as TradeApiModel;
const trades = [
  at("previous-week", 7, 30),
  at("monday", 7, 31),
  at("month-start", 8, 1),
  at("today", 8, 2, 10),
  at("tomorrow", 8, 3),
  at("next-week", 8, 7),
  at("next-month", 9, 1),
];

describe("dashboard equity period", () => {
  it("preserves all trades for the default view", () => {
    expect(tradesForEquityPeriod(trades, "All", now)).toBe(trades);
  });
  it("uses local day boundaries", () => {
    expect(tradesForEquityPeriod(trades, "Day", now).map(t => t.id)).toEqual(["today"]);
  });
  it("uses a Monday-start week even across month boundaries", () => {
    expect(tradesForEquityPeriod(trades, "Week", now).map(t => t.id)).toEqual(["monday", "month-start", "today", "tomorrow"]);
  });
  it("uses month boundaries", () => {
    expect(tradesForEquityPeriod(trades, "Month", now).map(t => t.id)).toEqual(["month-start", "today", "tomorrow", "next-week"]);
  });
  it("uses the opened date when the closed date is absent", () => {
    const item = { ...trades[3], openedAt: trades[3].closedAt!, closedAt: null };
    expect(tradesForEquityPeriod([item], "Day", now)).toEqual([item]);
  });
});
