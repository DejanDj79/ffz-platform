import { describe, expect, it, vi } from "vitest";
import { tradingDeskResults } from "@/lib/trading-desk/daily-results";
import { userTradeTags, mergeUserTradeTags } from "@/lib/journal/user-tags";
import { evaluateSizingCheck } from "@/lib/trading/sizing-check";
import { calculatePositionSize } from "@/lib/trading/position-size";
import { applyChallengeContractLimit } from "@/lib/prop-firms/calculator-integration";
import { createTradeStories } from "@/lib/creator/story-builder";
import { calculateWeeklyReview } from "@/lib/journal/weekly-review";
import type { JournalInstrument, TradeApiModel } from "@/lib/journal/types";

vi.mock("@/lib/journal/repository", () => ({ listTrades: vi.fn() }));

function trade(id: string, instrument: JournalInstrument, netPnl: number, contracts: number, closedAt = "2026-12-01T16:00:00Z", challengeId: string | null = null) {
  return { id, instrument, netPnl, contracts, closedAt, openedAt: closedAt, challengeId,
    tradingAccountId: null, direction: "LONG", status: "CLOSED", entryPrice: 19000, stopPrice: null,
    targetPrice: null, exitPrice: 19001, commissionFees: 0, grossPnl: netPnl, initialRisk: null,
    rMultiple: null, outcome: netPnl > 0 ? "WIN" : netPnl < 0 ? "LOSS" : "BREAKEVEN", tags: [],
    setup: null, notes: null, createdAt: closedAt, updatedAt: closedAt } satisfies TradeApiModel;
}

describe("scalping-friendly workflow", () => {
  it("includes all realized scalps, mixed mini/micro sizes and ET date boundary", () => {
    const scalps = Array.from({ length: 22 }, (_, i) => trade(String(i), "MNQ", -.1, 3));
    const rows = [...scalps, trade("mini", "NQ", 10.23, 1, undefined, "prop"),
      trade("previous", "NQ", 1000, 1, "2026-12-01T04:59:59Z"),
      { ...trade("open", "NQ", 200, 1), status: "OPEN" } as TradeApiModel];
    const now = new Date("2026-12-01T21:00:00Z");
    const result = tradingDeskResults(rows, now, "ALL");
    expect(result.closed).toHaveLength(23);
    expect(result.netCents).toBe(803);
    expect(result.instruments).toEqual([
      { instrument: "MNQ", count: 22, contracts: 66, netCents: -220 },
      { instrument: "NQ", count: 1, contracts: 1, netCents: 1023 },
    ]);
    expect(tradingDeskResults(rows, now, "prop").netCents).toBe(1023);
    expect(tradingDeskResults(rows, now, "NONE").netCents).toBe(-220);
  });
  it("hides internal historical tags but retains them across edits", () => {
    const tags = ["old", "FFZ:EXECUTION:DEVIATED", "FFZ:MINDSET:FEAR", "FFZ:PLANNED"];
    expect(userTradeTags(tags)).toEqual(["old"]);
    expect(mergeUserTradeTags(tags, ["new", "FFZ:FAKE", "new"])).toEqual(["new", ...tags.slice(1)]);
  });
  it("keeps weekly instrument and setup breakdowns and Creator stories objective despite legacy tags", () => {
    const rows = [
      { ...trade("m", "MNQ", -20, 3), setup: "ORB", notes: "Retest" },
      { ...trade("n", "NQ", 30, 1), setup: "ORB" },
    ];
    const legacy = rows.map((row) => ({ ...row, tags: ["FFZ:EXECUTION:DEVIATED", "FFZ:MINDSET:FEAR"] }));
    const filter = { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-02T00:00:00Z"), challengeId: null };
    expect(createTradeStories(legacy, filter)).toEqual(createTradeStories(rows, filter));
    expect(createTradeStories(legacy, filter).every((story) => story.tone !== "DISCIPLINE")).toBe(true);
    const review = calculateWeeklyReview(legacy, new Date("2026-12-02T12:00:00Z"));
    expect(review.instruments.map((row) => row.label).sort()).toEqual(["MNQ", "NQ"]);
    expect(review.setups).toMatchObject([{ label: "ORB", trades: 2, netPnl: 10 }]);
  });
  it("checks arithmetic without a personal daily trade or risk ceiling", () => {
    const calculated = calculatePositionSize({ instrument: "MNQ", entry: 19000, stop: 18980, maxRisk: 1000 });
    expect(calculated.maxContracts).toBe(25);
    expect(evaluateSizingCheck(calculated).fits).toBe(true);
    const capped = applyChallengeContractLimit(calculated, 10, null, null);
    expect(capped.maxContracts).toBe(10);
    expect(evaluateSizingCheck(capped, "IN_PROGRESS").fits).toBe(true);
    expect(evaluateSizingCheck(capped, "FAILED").fits).toBe(false);
    expect(evaluateSizingCheck({ ...calculated, maxContracts: 0, actualRisk: 0 }).fits).toBe(false);
  });
});
