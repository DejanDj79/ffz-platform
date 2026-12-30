import type { Metadata } from "next";
import { Inter, League_Spartan } from "next/font/google";
import { RouteShell } from "@/components/shell/RouteShell";
import "./globals.css";
import "./ui-tweaks.css";
import "./slate.css";

const leagueSpartan = League_Spartan({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-league-spartan",
  display: "swap",
});

const slateInter = Inter({
  subsets: ["latin"],
  variable: "--font-slate-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Futures From Zero",
  icons: { icon: { url: "/favicon-ffz-v3.png", type: "image/png", sizes: "32x32" } },
  description: "Futures From Zero trading tools, challenge tracking and journal.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${leagueSpartan.variable} ${slateInter.variable} ${leagueSpartan.className}`}>
        <RouteShell>{children}</RouteShell>
      </body>
    </html>
  );
}

