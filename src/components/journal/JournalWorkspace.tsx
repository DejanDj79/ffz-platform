"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ALL_ACCOUNTS, validCalendarMonth } from "@/lib/journal/calendar";
import { DisciplineReviewPanel } from "./DisciplineReviewPanel";
import { PlannedTradesPanel } from "./PlannedTradesPanel";
import { TradeJournal } from "./TradeJournal";
import styles from "./JournalWorkspace.module.css";

export function JournalWorkspace() {
  const [journalVersion, setJournalVersion] = useState(0);
  const params = useSearchParams();
  const rawMonth = params.get("month");
  const month = validCalendarMonth(rawMonth) ? rawMonth : "";
  const account = params.get("account") || ALL_ACCOUNTS;

  return (
    <>
      <TradeJournal key={`journal-${journalVersion}-${month}-${account}`} initialMonth={month} initialAccount={account} />

      <div className={styles.secondaryGrid}>
        <PlannedTradesPanel
          onTradeCompleted={() => setJournalVersion((current) => current + 1)}
        />
        <DisciplineReviewPanel key={`discipline-${journalVersion}`} />
      </div>
    </>
  );
}
