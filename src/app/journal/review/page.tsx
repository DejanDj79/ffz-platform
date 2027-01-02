import { Suspense } from "react";
import { TradeReviewViewer } from "@/components/journal/TradeReviewViewer";

export default function TradeReviewPage() {
  return <Suspense fallback={<p>Loading Trade Review…</p>}><TradeReviewViewer /></Suspense>;
}
