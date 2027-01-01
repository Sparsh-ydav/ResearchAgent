import type { Metadata } from "next";
import { STIX_Two_Text, Schibsted_Grotesk } from "next/font/google";
import { HOLD_EARLY_SUBMITS } from "@/lib/early-submits";
import { publicEnv } from "@/lib/env";
import "./globals.css";

// STIX Two was drawn for scientific publishing. Both fonts are downloaded at build time and served
// from this site; browsers never contact Google.
const display = STIX_Two_Text({ subsets: ["latin"], variable: "--font-stix" });
// Slanted type is rare, so only pages that show some fetch it.
const slanted = STIX_Two_Text({ subsets: ["latin"], style: "italic", variable: "--font-stix-italic", preload: false });
const text = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl()),
  title: { default: "ResearchMate", template: "%s · ResearchMate" },
  description: "Defend every word. One research paper, shared by a professor and a student.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${slanted.variable} ${text.variable}`}>
      <body className="min-h-screen">
        <script dangerouslySetInnerHTML={{ __html: HOLD_EARLY_SUBMITS }} />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-stock focus:px-4 focus:py-2 focus:font-bold"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
