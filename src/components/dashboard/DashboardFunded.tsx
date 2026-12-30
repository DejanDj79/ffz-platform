"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { fetchChallenges } from "@/lib/challenges/api-client";
import type { Challenge } from "@/lib/challenges/types";
import { fetchTrades } from "@/lib/journal/api-client";
import type { TradeApiModel } from "@/lib/journal/types";
import { fetchLedgerEntries } from "@/lib/ledger/api-client";
import type { LedgerEntryApiModel } from "@/lib/ledger/types";
import { fetchEconomicCalendar } from "@/lib/economic-calendar/api-client";
import type { EconomicCalendarPayload } from "@/lib/economic-calendar/types";
import {
  countdownText,
  filterEconomicEvents,
  localEventTime,
  nextHighImpactEvent,
} from "@/lib/economic-calendar/client-utils";
import {
  calculateDashboardSummary,
  calculatePerformanceSummary,
  type EquityPoint,
} from "@/lib/dashboard/summary";
import { EQUITY_PERIODS, tradesForEquityPeriod, type EquityPeriod } from "@/lib/dashboard/equity-period";
import { DashboardRecentTrades } from "./DashboardRecentTrades";
import styles from "./Dashboard.module.css";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

function challengeStatusLabel(status: string) {
  return status.replaceAll("_", " ");
}

function toneClass(value: number | null) {
  if (value == null || value === 0) return styles.neutral;
  return value > 0 ? styles.positive : styles.negative;
}

function formatSignedMoney(value: number) {
  return `${value > 0 ? "+" : ""}${money.format(value)}`;
}

function EquityChart({ points }: { points: EquityPoint[] }) {
  const width = 720;
  const height = 210;
  const padX = 18;
  const padY = 18;

  if (points.length === 0) {
    return (
      <div className={styles.chartEmpty}>
        Close trades in the Journal to build your equity curve.
      </div>
    );
  }

  const values = [0, ...points.map((point) => point.value)];
  const min = Math.min(...values);
  const max = Math.max(...values) + (values.every((value) => value === 0) ? 1 : 0);
  const span = max - min;

  const chartPoints = [
    { timestamp: points[0].timestamp, value: 0 },
    ...points,
  ];

  const coords = chartPoints.map((point, index) => {
    const x =
      padX +
      (index / Math.max(1, chartPoints.length - 1)) * (width - padX * 2);
    const y =
      padY +
      ((max - point.value) / span) * (height - padY * 2);
    return { x, y };
  });

  const path = coords
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");

  const zeroY = padY + ((max - 0) / span) * (height - padY * 2);

  return (
    <div className={styles.chartWrap}>
      <svg
        className={styles.equityChart}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Journal cumulative net P&L equity curve"
      >
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={padY + ratio * (height - padY * 2)}
            y2={padY + ratio * (height - padY * 2)}
            className={styles.chartGridLine}
          />
        ))}

        {zeroY >= padY && zeroY <= height - padY && (
          <line
            x1={padX}
            x2={width - padX}
            y1={zeroY}
            y2={zeroY}
            className={styles.zeroLine}
          />
        )}

        <path
          d={`${path} L${coords.at(-1)?.x ?? width - padX},${zeroY} L${coords[0]?.x ?? padX},${zeroY} Z`}
          fill="var(--slate-accent)" fillOpacity=".07"
        />
        <path d={path} fill="none" stroke="var(--slate-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>

      <div className={styles.chartScale}>
        <span>{money.format(max)}</span>
        <span>{money.format((max + min) / 2)}</span>
        <span>{money.format(min)}</span>
      </div>
      <div className={styles.chartDates}>
        <span>{new Date(points[0].timestamp).toLocaleDateString()}</span>
        <span>{points.length} closed {points.length === 1 ? "trade" : "trades"}</span>
        <span>{new Date(points.at(-1)!.timestamp).toLocaleDateString()}</span>
      </div>
    </div>
  );
}

export function DashboardFunded() {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [trades, setTrades] = useState<TradeApiModel[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryApiModel[]>([]);
  const [calendar, setCalendar] = useState<EconomicCalendarPayload | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [period, setPeriod] = useState<EquityPeriod>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);

    try {
      const [nextChallenges, nextTrades, nextLedger] = await Promise.all([
        fetchChallenges(),
        fetchTrades(),
        fetchLedgerEntries(),
      ]);

      setChallenges(nextChallenges);
      setTrades(nextTrades);
      setLedgerEntries(nextLedger);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Dashboard.");
    } finally {
      setLoading(false);
    }

    try {
      setCalendar(await fetchEconomicCalendar());
    } catch {
      setCalendar(null);
    }
  }

  useEffect(() => {
    void loadDashboard();

    const clock = window.setInterval(() => setNow(new Date()), 1_000);
    const calendarRefresh = window.setInterval(async () => {
      try {
        setCalendar(await fetchEconomicCalendar());
      } catch {
        // Calendar is supplemental. Keep the trading dashboard usable.
      }
    }, 60_000);

    return () => {
      window.clearInterval(clock);
      window.clearInterval(calendarRefresh);
    };
  }, []);

  const summary = useMemo(
    () => calculateDashboardSummary(challenges, trades, ledgerEntries, now),
    [challenges, trades, ledgerEntries, now],
  );

  // Period controls affect only the chart. Reuse the existing closed-trade calculation.
  const chart = useMemo(() => {
    if (period === "All") return summary.performance.equityCurve;
    return calculatePerformanceSummary(tradesForEquityPeriod(trades, period, now), now).equityCurve;
  }, [period, trades, now, summary.performance.equityCurve]);

  const challenge = summary.challenge.challenge;
  const funded = summary.challenge.isFunded;

  const todayEvents = useMemo(() => {
    if (!calendar) return [];
    return filterEconomicEvents(calendar.events, {
      window: "TODAY",
      impacts: new Set(["High", "Medium", "Low"]),
      usOnly: true,
      now,
    });
  }, [calendar, now]);

  const highImpactToday = todayEvents.filter((event) => event.impact === "High").length;
  const mediumImpactToday = todayEvents.filter((event) => event.impact === "Medium").length;

  const nextHigh = useMemo(
    () =>
      calendar
        ? nextHighImpactEvent(calendar.events, {
            usOnly: true,
            now,
          })
        : null,
    [calendar, now],
  );

  const challengeHealthClass =
    summary.challenge.health === "DANGER"
      ? styles.healthDanger
      : summary.challenge.health === "CAUTION"
        ? styles.healthCaution
        : styles.healthSafe;

  return (
    <main className={styles.page}>
      {loading && <p className={styles.loading} role="status">Loading dashboard…</p>}
      {error && (
        <div className={styles.error}>
          <span>{error}</span>
          <button type="button" onClick={() => void loadDashboard()}>
            Retry
          </button>
        </div>
      )}

      <section className={styles.topBar}>
        <div>
          <h1>Dashboard</h1>
          <p suppressHydrationWarning>{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · Local time</p>
        </div>

        <div className={styles.topActions}>
          <Link href="/trading-desk">Trading Desk ↗</Link>
        </div>
      </section>

      <section className={styles.kpiGrid}>
        <article className={styles.kpiCard}>
          <span>Account balance</span>
          <strong>{challenge ? money.format(challenge.currentBalance) : "—"}</strong>
          <small>{challenge?.name ?? "No active account"}</small>
        </article>
        <article className={styles.kpiCard}>
          <span>Drawdown buffer</span>
          <strong>{challenge ? money.format(summary.challenge.remainingDrawdown) : "—"}</strong>
          <small>Selected primary account</small>
        </article>
        <article className={styles.kpiCard}>
          <span>Today’s net P&amp;L</span>
          <strong className={toneClass(summary.performance.todayPnl)}>
            {formatSignedMoney(summary.performance.todayPnl)}
          </strong>
          <small>Closed journal trades today</small>
        </article>

        <article className={styles.kpiCard}>
          <span>Month net P&amp;L</span>
          <strong className={toneClass(summary.performance.monthPnl)}>
            {formatSignedMoney(summary.performance.monthPnl)}
          </strong>
          <small>Current calendar month</small>
        </article>

        <article className={styles.kpiCard}>
          <span>Win rate</span>
          <strong>
            {summary.journal.winRate == null ? "—" : `${summary.journal.winRate}%`}
          </strong>
          <small>
            {summary.journal.wins}W · {summary.journal.losses}L · {summary.journal.breakeven}BE
          </small>
        </article>

        <article className={styles.kpiCard}>
          <span>Profit factor</span>
          <strong>
            {summary.journal.profitFactor == null
              ? "—"
              : summary.journal.profitFactor === Infinity
                ? "∞"
                : number.format(summary.journal.profitFactor)}
          </strong>
          <small>{summary.journal.closedTrades} closed trades</small>
        </article>
      </section>

      <section className={styles.commandGrid}>
        <article className={`${styles.panel} ${styles.chartPanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>Net P&amp;L</span>
              <small>Closed trades · All journal accounts · {period === "All" ? "All time" : period === "Week" ? "This week (Monday–Sunday)" : period === "Month" ? "This month" : "Today"}</small>
            </div>
            <div className={styles.chartControls}>
              {EQUITY_PERIODS.map((value) => (
                <button key={value} type="button" aria-pressed={period === value}
                  onClick={() => setPeriod(value)}>{value}</button>
              ))}
            </div>
          </div>
          <strong className={styles.chartTotal + " " + toneClass(chart.at(-1)?.value ?? 0)}>{formatSignedMoney(chart.at(-1)?.value ?? 0)}</strong>
          <EquityChart points={chart} />
        </article>

        <article className={`${styles.panel} ${styles.challengePanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>{funded ? "Funded account" : "Evaluation progress"}</span>
              <small>{challenge ? `${challenge.propFirm} · ${challenge.phase.replaceAll("_", " ")}` : "No challenge selected"}</small>
            </div>
            {challenge && (
              <div className={styles.challengeBadges}>
                <span className={`${styles.healthBadge} ${challengeHealthClass}`}>
                  {summary.challenge.health}
                </span>
                <span className={styles.statusBadge}>{funded && summary.challenge.payoutEligible ? "PAYOUT ELIGIBLE" : challengeStatusLabel(challenge.status)}</span>
              </div>
            )}
          </div>

          {challenge ? (
            <div className={styles.challengeBody}>
              <div className={styles.challengeTitleRow}>
                <div>
                  <h2>{challenge.name}</h2>
                  <p>{money.format(challenge.accountSize)} account</p>
                </div>
                <div className={styles.balanceBlock}>
                  <span>Current balance</span>
                  <strong>{money.format(challenge.currentBalance)}</strong>
                  <small className={toneClass(summary.challenge.pnl)}>
                    {formatSignedMoney(summary.challenge.pnl)} from start
                  </small>
                </div>
              </div>

              <div className={styles.challengeMetricGrid}>
                {funded ? (
                  <>
                    <div>
                      <span>PAYOUT AVAILABLE</span>
                      <strong>{money.format(summary.challenge.payoutAvailable)}</strong>
                    </div>
                    <div>
                      <span>EST. TAKE-HOME</span>
                      <strong>{money.format(summary.challenge.estimatedPayout)}</strong>
                    </div>
                    <div>
                      <span>DRAWDOWN BUFFER</span>
                      <strong>{money.format(summary.challenge.remainingDrawdown)}</strong>
                    </div>
                    <div>
                      <span>DRAWDOWN FLOOR</span>
                      <strong>{money.format(summary.challenge.drawdownFloor)}</strong>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span>TARGET REMAINING</span>
                      <strong>{money.format(summary.challenge.targetRemaining)}</strong>
                    </div>
                    <div>
                      <span>DRAWDOWN BUFFER</span>
                      <strong>{money.format(summary.challenge.remainingDrawdown)}</strong>
                    </div>
                    <div>
                      <span>DRAWDOWN FLOOR</span>
                      <strong>{money.format(summary.challenge.drawdownFloor)}</strong>
                    </div>
                    <div>
                      <span>DAILY LOSS BUFFER</span>
                      <strong>
                        {summary.challenge.remainingDailyLoss == null
                          ? "NO LIMIT"
                          : money.format(summary.challenge.remainingDailyLoss)}
                      </strong>
                    </div>
                  </>
                )}
              </div>

              <div className={styles.barGroup}>
                <div className={styles.barLabel}>
                  <span>{funded ? "Payout readiness" : "Profit target"}</span>
                  <b>{number.format(funded ? summary.challenge.payoutReadinessPct : summary.challenge.targetProgressPct)}%</b>
                </div>
                <div className={styles.progressTrack}>
                  <i style={{ width: `${Math.max(0, Math.min(100, funded ? summary.challenge.payoutReadinessPct : summary.challenge.targetProgressPct))}%` }} />
                </div>

                <div className={styles.barLabel}>
                  <span>Drawdown buffer remaining</span>
                  <b>{number.format(summary.challenge.remainingDrawdownPct)}%</b>
                </div>
                <div className={`${styles.progressTrack} ${styles.drawdownTrack}`}>
                  <i style={{ width: `${Math.max(0, Math.min(100, summary.challenge.remainingDrawdownPct))}%` }} />
                </div>
              </div>

              <Link href="/challenges" className={styles.panelLink}>
                {funded ? "OPEN FUNDED TRACKER →" : "OPEN CHALLENGE PLANNER →"}
              </Link>
            </div>
          ) : (
            <div className={styles.emptyPanel}>
              <p>Create a challenge to track target progress and drawdown health.</p>
              <Link href="/challenges">CREATE CHALLENGE →</Link>
            </div>
          )}
        </article>

      </section>

      <section className={styles.bottomGrid}>
        <article className={`${styles.panel} ${styles.activityPanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>Recent trades</span>
              <small>Latest 5 closed journal trades</small>
            </div>
            <Link href="/journal">Journal →</Link>
          </div>

          <DashboardRecentTrades
            trades={trades}
            challenges={challenges}
            loading={loading}
          />
        </article>

        <article className={`${styles.panel} ${styles.moneyPanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>Real money</span>
              <small>Actual cash flow outside trading P&amp;L</small>
            </div>
            <Link href="/ledger">Ledger →</Link>
          </div>

          <div className={styles.moneyBody}>
            <span>NET CASH FLOW</span>
            <strong className={toneClass(summary.ledger.netCashFlow)}>
              {formatSignedMoney(summary.ledger.netCashFlow)}
            </strong>
            <p>Money received minus challenge fees, resets and other paid costs.</p>

            <div className={styles.moneyStats}>
              <div><span>PAID</span><strong className={styles.negative}>{money.format(summary.ledger.totalExpenses)}</strong></div>
              <div><span>RECEIVED</span><strong className={styles.positive}>{money.format(summary.ledger.totalIncome)}</strong></div>
              <div><span>PAYOUTS</span><strong>{money.format(summary.ledger.payouts)}</strong></div>
            </div>
          </div>
        </article>
      </section>

      <section className={styles.performanceGrid}>
        <article className={`${styles.panel} ${styles.marketPanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>Market risk</span>
              <small>US / USD economic events</small>
            </div>
            <Link href="/economic-calendar">Calendar →</Link>
          </div>

          <div className={styles.marketRiskBody}>
            <div className={styles.marketRiskStatus}>
              <span>TODAY</span>
              <strong
                className={
                  !calendar
                    ? styles.neutral
                    : highImpactToday > 0
                    ? styles.riskHigh
                    : mediumImpactToday > 0
                      ? styles.riskMedium
                      : styles.riskLow
                }
              >
                {calendar
                  ? highImpactToday > 0
                    ? "HIGH IMPACT"
                    : mediumImpactToday > 0
                      ? "MEDIUM IMPACT"
                      : "LOW IMPACT"
                  : "UNAVAILABLE"}
              </strong>
              <small>{highImpactToday} high · {mediumImpactToday} medium</small>
            </div>

            <div className={styles.nextEvent}>
              <span>NEXT HIGH IMPACT</span>
              {nextHigh ? (
                <>
                  <strong>{nextHigh.title}</strong>
                  <small>
                    {localEventTime(nextHigh.date).time} · {countdownText(nextHigh.date, now)}
                  </small>
                </>
              ) : (
                <>
                  <strong>NONE FOUND</strong>
                  <small>in loaded calendar range</small>
                </>
              )}
            </div>
          </div>

          <div className={styles.quickActions}>
            <Link href="/tools/risk-calculator">
              <div><strong>Risk Calculator</strong><small>Size the next setup</small></div>
            </Link>
            <Link href="/journal">
              <div><strong>Journal</strong><small>Log or review trades</small></div>
            </Link>
            <Link href="/ledger">
              <div><strong>Real Money</strong><small>Fees, resets and payouts</small></div>
            </Link>
          </div>
        </article>
        <article className={`${styles.panel} ${styles.performancePanel}`}>
          <div className={styles.panelHeader}>
            <div>
              <span>Performance</span>
              <small>Closed-trade quality metrics</small>
            </div>
          </div>

          <div className={styles.performanceStats}>
            <div><span>EXPECTANCY</span><strong className={toneClass(summary.performance.expectancy)}>{summary.performance.expectancy == null ? "—" : money.format(summary.performance.expectancy)}</strong></div>
            <div><span>AVERAGE R</span><strong>{summary.journal.averageR == null ? "—" : `${summary.journal.averageR > 0 ? "+" : ""}${number.format(summary.journal.averageR)}R`}</strong></div>
            <div><span>AVG WIN</span><strong className={styles.positive}>{summary.performance.averageWin == null ? "—" : money.format(summary.performance.averageWin)}</strong></div>
            <div><span>AVG LOSS</span><strong className={styles.negative}>{summary.performance.averageLoss == null ? "—" : money.format(summary.performance.averageLoss)}</strong></div>
            <div><span>BEST TRADE</span><strong className={styles.positive}>{summary.performance.bestTrade == null ? "—" : money.format(summary.performance.bestTrade)}</strong></div>
            <div><span>WORST TRADE</span><strong className={styles.negative}>{summary.performance.worstTrade == null ? "—" : money.format(summary.performance.worstTrade)}</strong></div>
          </div>
        </article>
      </section>


    </main>
  );
}

