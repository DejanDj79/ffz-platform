"use client";

import { useId, useState } from "react";
import { updateTradeViaApi } from "@/lib/journal/api-client";
import type { TradeApiModel } from "@/lib/journal/types";
import styles from "./TradeNoteEditor.module.css";

export function TradeNoteEditor({ trade, onSaved, rows = 6, onDirtyChange }: {
  trade: TradeApiModel;
  onSaved: (trade: TradeApiModel) => void;
  rows?: number;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const id = useId();
  const [note, setNote] = useState(trade.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const updated = await updateTradeViaApi(trade.id, { notes: note.trim() || null });
      onSaved(updated);
      setNote(updated.notes ?? "");
      onDirtyChange?.(false);
      setMessage("Note saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save note.");
    } finally { setSaving(false); }
  }

  return <div className={styles.noteEditor}>
    <label htmlFor={id}>Trade note (optional)</label>
    <textarea id={id} value={note} rows={rows} maxLength={10000} onChange={(event) => { setNote(event.target.value); setMessage(""); setError(""); onDirtyChange?.(event.target.value.trim() !== (trade.notes ?? "")); }} disabled={saving} placeholder="Add a note about this trade…" />
    <button type="button" disabled={saving || note.trim() === (trade.notes ?? "")} onClick={() => void save()}>{saving ? "Saving…" : "Save note"}</button>
    {message && <small role="status">{message}</small>}
    {error && <small role="alert">{error}</small>}
  </div>;
}

