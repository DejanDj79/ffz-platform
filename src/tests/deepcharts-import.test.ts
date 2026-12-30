import { describe, expect, it } from "vitest";
import { parseDeepChartsCsv } from "@/lib/journal/deepcharts-import";
import { calculateTradeMetrics } from "@/lib/journal/calculations";
import { journalTradeCreateSchema } from "@/lib/journal/validation";

describe("DeepCharts CSV import", () => {
  it("parses the documented Trade List columns and infers fees from reported P&L", () => {
    const csv = [
      "Symbol,Quantity,Entry DT,Entry Price,Exit DT,Exit Price,ProfitLoss",
      "CME:MNQZ6,1,09/02/2026 09:30:00,20000,09/02/2026 09:35:00,20010,15",
      "CME:NQZ6,-2,09/02/2026 10:00:00,25000,09/02/2026 10:05:00,24990,390",
    ].join("\n");

    const result = parseDeepChartsCsv(csv, {
      challengeId: "11111111-1111-4111-8111-111111111111",
      timeZone: "America/New_York",
    });

    expect(result.fatalErrors).toEqual([]);
    expect(result.rows).toHaveLength(2);

    expect(result.rows[0].input).toMatchObject({
      instrument: "MNQ",
      direction: "LONG",
      contracts: 1,
      entryPrice: 20000,
      exitPrice: 20010,
      commissionFees: 5,
      openedAt: "2026-09-02T13:30:00.000Z",
      closedAt: "2026-09-02T13:35:00.000Z",
    });
    expect(result.rows[0].calculatedGrossPnl).toBe(20);
    expect(result.rows[0].reportedPnl).toBe(15);

    expect(result.rows[1].input).toMatchObject({
      instrument: "NQ",
      direction: "SHORT",
      contracts: 2,
      commissionFees: 10,
    });
    expect(result.rows[1].calculatedGrossPnl).toBe(400);
    expect(result.rows[1].reportedPnl).toBe(390);
  });

  it("supports quoted CSV values and UTC timestamps", () => {
    const csv = [
      'Symbol,Quantity,Entry DT,Entry Price,Exit DT,Exit Price,ProfitLoss',
      '"MESU6",1,"2026-09-02 14:00:00","6,500.00","2026-09-02 14:10:00","6,502.00","$10.00"',
    ].join("\n");

    const result = parseDeepChartsCsv(csv, {
      challengeId: null,
      timeZone: "UTC",
    });

    expect(result.fatalErrors).toEqual([]);
    expect(result.rows[0].error).toBeNull();
    expect(result.rows[0].input).toMatchObject({
      instrument: "MES",
      direction: "LONG",
      entryPrice: 6500,
      exitPrice: 6502,
      openedAt: "2026-09-02T14:00:00.000Z",
      closedAt: "2026-09-02T14:10:00.000Z",
      commissionFees: 0,
    });
  });

  it("rejects files that are not DeepCharts Trade List exports", () => {
    const result = parseDeepChartsCsv(
      "Symbol,Quantity,Entry Price\nMNQ,1,20000",
      { challengeId: null, timeZone: "UTC" },
    );

    expect(result.rows).toEqual([]);
    expect(result.fatalErrors).toHaveLength(1);
    expect(result.fatalErrors[0]).toContain("Missing columns");
  });

  it("marks unsupported futures symbols as invalid instead of importing them", () => {
    const csv = [
      "Symbol,Quantity,Entry DT,Entry Price,Exit DT,Exit Price,ProfitLoss",
      "CLZ6,1,09/02/2026 09:30:00,70,09/02/2026 09:35:00,71,1000",
    ].join("\n");

    const result = parseDeepChartsCsv(csv, {
      challengeId: null,
      timeZone: "UTC",
    });

    expect(result.rows[0].input).toBeNull();
    expect(result.rows[0].error).toContain("FFZ currently supports MNQ, MES, NQ and ES");
  });
});

describe("DeepCharts extended Trade List format", () => {
  const header = "Symbol;Quantity;Entry DT;Entry Price;Exit DT;Exit Price;ProfitLoss;NetProfitLoss;Commission";
  const options = { challengeId: null, timeZone: "Europe/Belgrade" } as const;
  // Synthetic fixtures use the exact exported header, CRLF and timestamp precision.
  // Signed Quantity refers to the closing order, not the original position.
  const csv = (rows: string[], columns = header) => ["\uFEFF" + columns, ...rows, ""].join("\r\n");

  it("imports semicolon CSV with the correct LONG/SHORT, contract count, millisecond timestamps and gross/net/fees", () => {
    const result = parseDeepChartsCsv(csv([
      "NQ;1;2026-12-29 16:00:00;25000;2026-12-29 16:02:04.828;25010;-200;-204.50;4.50",
      "NQ;2;2026-12-29 16:10:00;25020;2026-12-29 16:12:17.826;25000;800;791;9",
      "NQ;-1;2026-12-29 16:20:00;25000.25;2026-12-29 16:25:00.5;25005.25;100;95.50;4.50",
      "NQ;-1;2026-12-29 16:30:00;25000;2026-12-29 16:32:00;24995;-100;-104.50;4.50",
      "MNQ;-3;2026-12-29 16:40:00;25000;2026-12-29 16:42:00;25000;0;-3;3",
    ]), options);
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows).toHaveLength(5);
    expect(result.rows.every((row) => row.error === null && row.warnings.length === 0)).toBe(true);
    expect(result.rows.map((row) => row.input?.direction)).toEqual(["SHORT", "SHORT", "LONG", "LONG", "LONG"]);
    expect(result.rows.map((row) => row.input?.contracts)).toEqual([1, 2, 1, 1, 3]);
    expect(result.rows.map((row) => row.calculatedGrossPnl)).toEqual([-200, 800, 100, -100, 0]);
    expect(result.rows.map((row) => row.reportedPnl)).toEqual([-204.5, 791, 95.5, -104.5, -3]);
    expect(result.rows.map((row) => row.input?.commissionFees)).toEqual([4.5, 9, 4.5, 4.5, 3]);
    expect(result.rows[0].input).toMatchObject({
      openedAt: "2026-12-29T15:00:00.000Z",
      closedAt: "2026-12-29T15:02:04.828Z",
    });
    expect(result.rows[2].input?.closedAt).toBe("2026-12-29T15:25:00.500Z");
    for (const row of result.rows) {
      const input = journalTradeCreateSchema.parse(row.input);
      const metrics = calculateTradeMetrics(input);
      expect(metrics.grossPnl).toBe(row.calculatedGrossPnl);
      expect(metrics.netPnl).toBe(row.reportedPnl);
    }
  });

  it("supports the same extended columns in a quoted, comma-delimited export", () => {
    const result = parseDeepChartsCsv([
      header.replaceAll(";", ","),
      '"NQ",-1,"2026-12-29 16:00:00","25,000.00","2026-12-29 16:02:00.125","25,001.00",20,17,3',
    ].join("\n"), options);
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows[0].error).toBeNull();
    expect(result.rows[0].input).toMatchObject({ direction: "LONG", commissionFees: 3, entryPrice: 25000, exitPrice: 25001 });
    expect(result.rows[0].reportedPnl).toBe(17);
  });

  it("handles decimal commas in semicolon files, including quoted fields", () => {
    const result = parseDeepChartsCsv(csv([
      '"NQ";-1;2026-12-29 16:00:00;"25.000,25";2026-12-29 16:02:00;25001,25;20;15,50;4,50',
    ]), options);
    expect(result.rows[0].error).toBeNull();
    expect(result.rows[0].input).toMatchObject({ entryPrice: 25000.25, exitPrice: 25001.25, direction: "LONG", commissionFees: 4.5 });
    expect(result.rows[0].reportedPnl).toBe(15.5);
  });

  it("rejects inconsistent gross or net values rather than inventing fees or reversing the trade", () => {
    const result = parseDeepChartsCsv(csv([
      "NQ;1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;195;5",
      "NQ;-1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;190;5",
      "NQ;-1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;200;-5",
      "NQ;-1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;200;",
      "NQ;-1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;;0",
      "NQ;-1;2026-12-29 16:00:00;25000;2026-12-29 16:02:00;25010;200;200",
    ]), options);
    expect(result.rows.map((row) => row.input)).toEqual(Array(6).fill(null));
    expect(result.rows[0].error).toContain("price-derived gross P&L");
    expect(result.rows[1].error).toContain("gross P&L minus Commission");
    expect(result.rows[2].error).toContain("Commission must be");
    expect(result.rows[3].error).toContain("Commission must be");
    expect(result.rows[4].error).toContain("NetProfitLoss is invalid");
    expect(result.rows[5].error).toContain("different number of columns");
  });

  it("requires both extended money columns when either is present", () => {
    const result = parseDeepChartsCsv(csv([], header.replace(";Commission", "")), options);
    expect(result.rows).toEqual([]);
    expect(result.fatalErrors[0]).toContain("both NetProfitLoss and Commission");
  });
});
