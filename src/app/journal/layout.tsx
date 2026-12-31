import type { ReactNode } from "react";
import { JournalNavigation } from "@/components/journal/JournalNavigation";
import "./JournalTypography.css";

export default function JournalLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <div className="journalTypography"><JournalNavigation />{children}</div>;
}
