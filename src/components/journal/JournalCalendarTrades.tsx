"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { calendarScopeHref, calendarTradeDate, sumCalendarCents } from "@/lib/journal/calendar";
import { filterCalendarTrades } from "@/lib/journal/calendar-trades";
import { tradeDurationMs } from "@/lib/journal/trade-review";
import { JOURNAL_INSTRUMENTS, type TradeApiModel } from "@/lib/journal/types";
import { TradeNoteEditor } from "./TradeNoteEditor";
import styles from "./JournalCalendar.module.css";

const dateFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "America/New_York" });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "exceptZero" });
const money = (cents: number) => usd.format(cents / 100);
const tone = (value: number) => value > 0 ? styles.positive : value < 0 ? styles.negative : "";

function duration(trade: TradeApiModel) {
  const ms = tradeDurationMs(trade);
  if (ms == null) return "—";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function JournalCalendarTrades({ trades, month, account, date, mode, onMode, onSaved }: {
  trades: TradeApiModel[];
  month: string;
  account: string;
  date: string;
  mode: "day" | "month";
  onMode: (mode: "day" | "month") => void;
  onSaved: (trade: TradeApiModel) => void;
}) {
  const [instrument, setInstrument] = useState("ALL");
  const [outcome, setOutcome] = useState("ALL");
  const [query, setQuery] = useState("");
  const [noteId, setNoteId] = useState<string | null>(null);
  const filtered = useMemo(() => filterCalendarTrades(trades, { instrument, outcome, query }), [trades, instrument, outcome, query]);
  const filteredNet = sumCalendarCents(filtered);
  const activeFilters = instrument !== "ALL" || outcome !== "ALL" || query.trim() !== "";
  const heading = mode === "day" ? dateFormat.format(new Date(date + "T00:00:00Z")) : "Month trades";
  const scopeHref = calendarScopeHref("/journal/trades", month, account);

  return <section className={styles.detail} aria-label="Calendar trades">
    <header className={styles.detailHeader}>
      <div><h2>{heading}</h2><small>{filtered.length}{activeFilters ? ` of ${trades.length}` : ""} closed trades</small></div>
      <div className={styles.detailControls}>
        <div className={styles.tableModes} role="group" aria-label="Trade list period">
          <button type="button" aria-pressed={mode === "day"} onClick={() => { setNoteId(null); onMode("day"); }}>Day</button>
          <button type="button" aria-pressed={mode === "month"} onClick={() => { setNoteId(null); onMode("month"); }}>Month</button>
        </div>
        <div className={styles.detailResults}><strong className={tone(filteredNet)}>{money(filteredNet)}</strong><small>{activeFilters ? "Filtered" : mode === "day" ? "Daily" : "Monthly"} net P&amp;L</small></div>
      </div>
    </header>
    <div className={styles.tradeFilters}>
      <select aria-label="Filter instrument" value={instrument} onChange={(event) => { setNoteId(null); setInstrument(event.target.value); }}>
        <option value="ALL">All instruments</option>
        {JOURNAL_INSTRUMENTS.map((symbol) => <option key={symbol} value={symbol}>{symbol}</option>)}
      </select>
      <select aria-label="Filter outcome" value={outcome} onChange={(event) => { setNoteId(null); setOutcome(event.target.value); }}>
        <option value="ALL">All outcomes</option>
        <option value="WIN">Wins</option><option value="LOSS">Losses</option><option value="BREAKEVEN">Break-even</option>
      </select>
      <input aria-label="Search trade notes" value={query} onChange={(event) => { setNoteId(null); setQuery(event.target.value); }} placeholder="Search notes, setup…" />
      {activeFilters && <button type="button" onClick={() => { setNoteId(null); setInstrument("ALL"); setOutcome("ALL"); setQuery(""); }}>Clear</button>}
    </div>
    {filtered.length ? <div className={styles.tableWrap} tabIndex={0} aria-label="Scrollable trade list">
      <table className={styles.tradeTable}>
        <thead><tr><th>Closed (ET)</th><th>Trade</th><th className={styles.desktopColumn}>Duration</th><th className={styles.numeric}>Net P&amp;L</th><th><span className={styles.srOnly}>Actions</span></th></tr></thead>
        <tbody>{filtered.map((trade) => <Fragment key={trade.id}>
          <tr>
            <td>{mode === "month" && <small className={styles.tradeMeta}>{calendarTradeDate(trade)}</small>}{timeFormat.format(new Date(trade.closedAt!))}</td>
            <td><strong className={styles.instrument}>{trade.instrument}</strong><small className={styles.tradeMeta}>{trade.direction} · {trade.contracts} {trade.contracts === 1 ? "ct" : "cts"}</small></td>
            <td className={styles.desktopColumn}>{duration(trade)}</td>
            <td className={`${styles.numeric} ${tone(trade.netPnl!)}`}>{usd.format(trade.netPnl!)}</td>
            <td><div className={styles.tradeActions}>
              <button type="button" aria-expanded={noteId === trade.id} onClick={() => setNoteId((current) => current === trade.id ? null : trade.id)} title={trade.notes ? "Edit existing note" : "Add trade note"}>{noteId === trade.id ? "Close note" : trade.notes ? "Edit note" : "Add note"}</button>
              <Link href={calendarScopeHref("/journal/review", month, account) + "&trade=" + encodeURIComponent(trade.id)}>Review</Link>
            </div></td>
          </tr>
          {noteId === trade.id && <tr><td colSpan={5} className={styles.noteCell}>
            <TradeNoteEditor key={trade.id} trade={trade} onSaved={onSaved} />
          </td></tr>}
        </Fragment>)}</tbody>
      </table>
    </div> : <p className={styles.emptyDetail}>{activeFilters ? "No trades match these filters." : `No closed trades for this ${mode}.`}</p>}
    <footer className={styles.detailFooter}><Link href={scopeHref}>Manage trade history →</Link></footer>
  </section>;
}
