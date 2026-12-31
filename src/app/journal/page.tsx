import { Suspense } from "react";
import { JournalCalendarWorkspace } from "@/components/journal/JournalCalendarWorkspace";

export default function JournalPage() {
  return <Suspense fallback={<p>Loading Journal…</p>}><JournalCalendarWorkspace /></Suspense>;
}
