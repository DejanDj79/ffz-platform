"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchChallenges } from "@/lib/challenges/api-client";
import type { Challenge } from "@/lib/challenges/types";
import { fetchTradeAttachments, fetchTrades, JOURNAL_TRADES_CHANGED_EVENT, tradeAttachmentImageUrl } from "@/lib/journal/api-client";
import { accountOptions, ALL_ACCOUNTS, calendarScopeHref, calendarTradeDate, NO_CHALLENGE, validCalendarMonth } from "@/lib/journal/calendar";
import { formatReviewDuration, formatReviewTimestamp, reviewScopeHref, selectTradeReviewTrades, type TradeReviewInstrumentFilter } from "@/lib/journal/trade-review";
import { JOURNAL_INSTRUMENTS, type TradeApiModel, type TradeAttachmentApiModel } from "@/lib/journal/types";
import { TradeNoteEditor } from "./TradeNoteEditor";
import presentationStyles from "./TradeReviewPresentation.module.css";
import styles from "./TradeReviewViewer.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const price = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const amount = (value: number | null) => value == null || !Number.isFinite(value) ? "—" : money.format(value);
const signed = (value: number | null) => value != null && value > 0 ? "+" + amount(value) : amount(value);
const tone = (value: number | null) => value != null && value > 0 ? styles.positive : value != null && value < 0 ? styles.negative : "";
const px = (value: number | null) => value == null || !Number.isFinite(value) ? "—" : price.format(value);

function tradeOptionLabel(trade: TradeApiModel) {
  return `${formatReviewTimestamp(trade.closedAt)} · ${trade.instrument} ${trade.direction} ×${trade.contracts} · ${signed(trade.netPnl)}`;
}
function challengeLabel(trade: TradeApiModel, challenges: Challenge[]) {
  return trade.challengeId ? challenges.find(({ id }) => id === trade.challengeId)?.name ?? "Archived / unknown challenge" : "No challenge";
}
function isKeyboardControlTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true']") != null);
}

function Execution({ trade }: { trade: TradeApiModel }) {
  const extra = trade.stopPrice != null || trade.targetPrice != null || trade.initialRisk != null || trade.rMultiple != null || Boolean(trade.setup?.trim());
  return <article className={styles.execution}>
    <header className={styles.panelHeader}><h2>Execution</h2><small>New York time (ET)</small></header>
    <dl className={styles.executionGrid}>
      <div><dt>Opened</dt><dd>{formatReviewTimestamp(trade.openedAt)}</dd></div>
      <div><dt>Closed</dt><dd>{formatReviewTimestamp(trade.closedAt)}</dd></div>
      <div><dt>Entry price</dt><dd>{px(trade.entryPrice)}</dd></div>
      <div><dt>Exit price</dt><dd>{px(trade.exitPrice)}</dd></div>
      <div><dt>Gross P&amp;L</dt><dd className={tone(trade.grossPnl)}>{signed(trade.grossPnl)}</dd></div>
      <div><dt>Commission &amp; fees</dt><dd>{amount(trade.commissionFees)}</dd></div>
    </dl>
    {extra && <details className={styles.additional}>
      <summary>Additional trade details</summary>
      <dl className={styles.executionGrid}>
        {trade.stopPrice != null && <div><dt>Stop price</dt><dd>{px(trade.stopPrice)}</dd></div>}
        {trade.targetPrice != null && <div><dt>Target price</dt><dd>{px(trade.targetPrice)}</dd></div>}
        {trade.initialRisk != null && <div><dt>Initial risk</dt><dd>{amount(trade.initialRisk)}</dd></div>}
        {trade.rMultiple != null && <div><dt>R multiple</dt><dd>{px(trade.rMultiple)}R</dd></div>}
        {trade.setup?.trim() && <div><dt>Setup</dt><dd>{trade.setup}</dd></div>}
      </dl>
    </details>}
  </article>;
}

type AttachmentState = { tradeId: string; items: TradeAttachmentApiModel[]; selected: string | null; loading: boolean; error: string };
type ReviewData = { trades: TradeApiModel[]; challenges: Challenge[] };

export function TradeReviewViewer() {
  const params = useSearchParams();
  const rawMonth = params.get("month");
  const month = validCalendarMonth(rawMonth) ? rawMonth : "";
  const account = params.get("account") || ALL_ACCOUNTS;
  const rawInstrument = params.get("instrument") ?? "ALL";
  const instrument: TradeReviewInstrumentFilter = JOURNAL_INSTRUMENTS.some((value) => value === rawInstrument) ? rawInstrument as TradeReviewInstrumentFilter : "ALL";
  const requestedTrade = params.get("trade");
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [attachmentState, setAttachmentState] = useState<AttachmentState | null>(null);
  const [attachmentVersion, setAttachmentVersion] = useState(0);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [presentationMode, setPresentationMode] = useState(false);
  const ownedFullscreen = useRef(false);
  const dirtyNoteId = useRef<string | null>(null);
  const trades = useMemo(() => selectTradeReviewTrades(data?.trades ?? [], instrument, month, account), [data, instrument, month, account]);
  const accounts = useMemo(() => accountOptions(data?.challenges ?? [], data?.trades ?? []), [data]);
  const months = useMemo(() => {
    const values = new Set((data?.trades ?? []).map(calendarTradeDate).filter((date): date is string => date != null).map((date) => date.slice(0, 7)));
    if (month) values.add(month);
    return [...values].sort().reverse();
  }, [data, month]);
  const requestedIndex = trades.findIndex((trade) => trade.id === requestedTrade);
  const currentIndex = Math.max(0, requestedIndex);
  const trade = trades[currentIndex] ?? null;
  const scopedAttachments = attachmentState?.tradeId === trade?.id ? attachmentState : null;
  const attachments = scopedAttachments?.items ?? [];
  const activeAttachment = attachments.find(({ id }) => id === scopedAttachments?.selected) ?? attachments[0] ?? null;
  const isLoadingAttachments = scopedAttachments == null || scopedAttachments.loading;
  const imageKey = activeAttachment && trade ? trade.id + ":" + activeAttachment.id : "";
  const hasImage = Boolean(activeAttachment);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all([fetchTrades(), fetchChallenges().catch(() => [] as Challenge[])]).then(([allTrades, challenges]) => {
      if (!cancelled) setData({ trades: allTrades, challenges });
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load Trade Review.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [version]);
  useEffect(() => {
    const refresh = () => setVersion((value) => value + 1);
    window.addEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(JOURNAL_TRADES_CHANGED_EVENT, refresh);
  }, []);

  const tradeId = trade?.id;
  useEffect(() => {
    if (!tradeId) return;
    let cancelled = false;
    setFailedImage(null);
    setAttachmentState({ tradeId, items: [], selected: null, loading: true, error: "" });
    fetchTradeAttachments(tradeId).then((items) => {
      if (!cancelled) setAttachmentState({ tradeId, items, selected: items[0]?.id ?? null, loading: false, error: "" });
    }).catch((err: unknown) => {
      if (!cancelled) setAttachmentState({ tradeId, items: [], selected: null, loading: false, error: err instanceof Error ? err.message : "Unable to load screenshots." });
    });
    return () => { cancelled = true; };
  }, [tradeId, attachmentVersion]);

  const changeScope = useCallback((nextMonth: string, nextAccount: string, nextInstrument: TradeReviewInstrumentFilter, nextTrade?: string) => {
    const selected = nextTrade || selectTradeReviewTrades(data?.trades ?? [], nextInstrument, nextMonth, nextAccount).find((item) => item.id === tradeId)?.id;
    if (selected !== tradeId && dirtyNoteId.current === tradeId && !window.confirm("Leave this trade without saving its note?")) return;
    if (selected !== tradeId) dirtyNoteId.current = null;
    window.history.replaceState(null, "", reviewScopeHref(nextMonth, nextAccount, nextInstrument, selected));
  }, [data, tradeId]);

  const moveTrade = useCallback((offset: number) => {
    if (trades.length < 2) return;
    const next = trades[(currentIndex + offset + trades.length) % trades.length];
    changeScope(month, account, instrument, next.id);
  }, [trades, currentIndex, changeScope, month, account, instrument]);

  const exitPresentation = useCallback(() => {
    const shouldExit = ownedFullscreen.current;
    ownedFullscreen.current = false;
    setPresentationMode(false);
    if (shouldExit && document.fullscreenElement && document.exitFullscreen) void document.exitFullscreen().catch(() => undefined);
  }, []);

  function enterPresentation() {
    setPresentationMode(true);
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    ownedFullscreen.current = true;
    void document.documentElement.requestFullscreen().catch(() => { ownedFullscreen.current = false; });
  }

  useEffect(() => {
    if (!presentationMode) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onFullscreenChange = () => {
      if (ownedFullscreen.current && !document.fullscreenElement) {
        ownedFullscreen.current = false;
        setPresentationMode(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); exitPresentation(); return; }
      if (isKeyboardControlTarget(event.target)) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        moveTrade(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [presentationMode, moveTrade, exitPresentation]);
  useEffect(() => () => {
    if (ownedFullscreen.current && document.fullscreenElement && document.exitFullscreen) {
      ownedFullscreen.current = false;
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);
  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirtyNoteId.current) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  function saveNote(updated: TradeApiModel) {
    setData((current) => current ? { ...current, trades: current.trades.map((item) => item.id === updated.id ? updated : item) } : current);
  }

  return <main className={`${styles.page} ${presentationMode ? presentationStyles.presentationPage : ""}`}>
    <section className={`${styles.toolbar} ${presentationMode ? presentationStyles.presentationToolbar : ""}`} aria-label="Trade selection">
      <div className={styles.filters}>
        <label><span>Month (ET)</span><select aria-label="Review month" value={month} onChange={(event) => changeScope(event.target.value, account, instrument)}>
          <option value="">All months</option>{months.map((value) => <option key={value} value={value}>{monthFormat.format(new Date(value + "-01T00:00:00Z"))}</option>)}
        </select></label>
        <label><span>Account</span><select aria-label="Review account" value={account} onChange={(event) => changeScope(month, event.target.value, instrument)}>
          <option value={ALL_ACCOUNTS}>All accounts</option><option value={NO_CHALLENGE}>No challenge</option>
          {accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          {account !== ALL_ACCOUNTS && account !== NO_CHALLENGE && !accounts.some(({ id }) => id === account) && <option value={account}>Unknown challenge</option>}
        </select></label>
        <label><span>Instrument</span><select aria-label="Review instrument" value={instrument} onChange={(event) => changeScope(month, account, event.target.value as TradeReviewInstrumentFilter)}>
          <option value="ALL">All instruments</option>{JOURNAL_INSTRUMENTS.map((item) => <option key={item} value={item}>{item}</option>)}
        </select></label>
        <label className={styles.tradeField}><span>Trade · closed (ET)</span><select aria-label="Select trade" value={trade?.id ?? ""} disabled={!trades.length || loading} onChange={(event) => changeScope(month, account, instrument, event.target.value)}>
          {!trades.length && <option value="">No closed trades</option>}
          {trades.map((item) => <option key={item.id} value={item.id}>{tradeOptionLabel(item)}</option>)}
        </select></label>
      </div>
      <div className={styles.toolbarActions}>
        <div className={styles.navigator} role="group" aria-label="Trade navigation">
          <button type="button" aria-label="Previous trade" disabled={trades.length < 2 || loading} onClick={() => moveTrade(-1)}>‹</button>
          <span aria-live="polite">{trade ? `${currentIndex + 1} of ${trades.length}` : "0 trades"}</span>
          <button type="button" aria-label="Next trade" disabled={trades.length < 2 || loading} onClick={() => moveTrade(1)}>›</button>
        </div>
        {presentationMode && <span className={presentationStyles.modeHint}>← / → · Esc</span>}
        <button type="button" className={styles.presentationButton} aria-pressed={presentationMode} disabled={!trade && !presentationMode} onClick={presentationMode ? exitPresentation : enterPresentation}>{presentationMode ? "Exit presentation" : "Presentation"}</button>
      </div>
    </section>
    {loading ? <p className={styles.state} role="status">Loading closed trades…</p> : error ? <div className={styles.state} role="alert">{error} <button className={styles.textButton} type="button" onClick={() => setVersion((value) => value + 1)}>Retry</button></div> : <>
      {requestedTrade && requestedIndex < 0 && <p className={styles.notice} role="status">Requested trade is not available in this selection.{trade ? " Showing the latest matching trade." : ""}</p>}
      {!trade ? <p className={styles.state}>No closed trades match these filters.</p> : <>
        <section className={styles.tradeHeader} aria-label="Selected trade">
          <div className={styles.identity}><h2>{trade.instrument} <span>{trade.direction === "LONG" ? "Long" : "Short"}</span></h2><small>{challengeLabel(trade, data?.challenges ?? [])}</small></div>
          <div><span>Net P&amp;L</span><strong className={tone(trade.netPnl)}>{signed(trade.netPnl)}</strong></div>
          <div><span>Contracts</span><strong>{trade.contracts}</strong></div>
          <div><span>Duration</span><strong>{formatReviewDuration(trade)}</strong></div>
        </section>
        <section className={`${styles.viewer} ${hasImage ? styles.hasMedia : styles.noMedia} ${presentationMode ? presentationStyles.presentationViewer : ""}`}>
          <Execution key={trade.id} trade={trade} />
          <article className={styles.notes}>
            <header className={styles.panelHeader}><h2>Notes</h2></header>
            <div className={styles.noteBody}><TradeNoteEditor key={trade.id} trade={trade} rows={4} onSaved={saveNote} onDirtyChange={(dirty) => {
              if (dirty) dirtyNoteId.current = trade.id;
              else if (dirtyNoteId.current === trade.id) dirtyNoteId.current = null;
            }} /></div>
          </article>
          <article className={styles.media}>
            <header className={styles.panelHeader}><h2>Screenshots{attachments.length > 1 && <small className={styles.imageCount}> {attachments.findIndex(({ id }) => id === activeAttachment?.id) + 1}/{attachments.length}</small>}</h2>
              {activeAttachment && <small className={styles.filename} title={activeAttachment.originalFilename}>{activeAttachment.originalFilename}</small>}
            </header>
            {isLoadingAttachments ? <p className={styles.mediaState} role="status">Loading screenshots…</p> : scopedAttachments?.error ? <div className={styles.mediaState} role="alert">{scopedAttachments.error} <button type="button" className={styles.textButton} onClick={() => setAttachmentVersion((value) => value + 1)}>Retry</button></div> :
              activeAttachment ? <>
                <div className={`${styles.imageStage} ${presentationMode ? presentationStyles.presentationImageStage : ""}`}>
                  {failedImage === imageKey ? <div className={styles.mediaState} role="alert">Unable to display this screenshot. <button type="button" className={styles.textButton} onClick={() => { setFailedImage(null); setImageVersion((value) => value + 1); }}>Retry</button></div> :
                    <img key={imageKey + ":" + imageVersion} src={tradeAttachmentImageUrl(trade.id, activeAttachment.id)} alt={activeAttachment.originalFilename} onError={() => setFailedImage(imageKey)} />}
                </div>
                {attachments.length > 1 && <div className={styles.thumbnails} aria-label="Trade screenshots">{attachments.map((attachment, index) => <button type="button" key={attachment.id} aria-pressed={activeAttachment.id === attachment.id} aria-label={`View screenshot ${index + 1}: ${attachment.originalFilename}`} title={attachment.originalFilename} onClick={() => {
                  setFailedImage(null);
                  setAttachmentState((current) => current?.tradeId === trade.id ? { ...current, selected: attachment.id } : current);
                }}><img loading="lazy" src={tradeAttachmentImageUrl(trade.id, attachment.id)} alt="" /></button>)}</div>}
              </> : <div className={styles.mediaState}><span>No screenshots attached.</span><Link href={calendarScopeHref("/journal/trades", month, account)}>Manage in trade history →</Link></div>}
          </article>
        </section>
      </>}
    </>}
  </main>;
}
