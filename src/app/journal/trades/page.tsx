import { Suspense } from "react";
import { JournalWorkspace } from "@/components/journal/JournalWorkspace";

export default function JournalTradesPage() {
  return <Suspense fallback={<p>Loading trades…</p>}><JournalWorkspace /></Suspense>;
}
