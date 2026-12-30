import type { Metadata } from "next";
import { Gasoek_One, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

// Downloaded at build time and served from this site; browsers never contact Google.
const display = Gasoek_One({ weight: "400", subsets: ["latin"], variable: "--font-gasoek" });
const text = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  title: { default: "ResearchMate", template: "%s · ResearchMate" },
  description: "One research paper, one student, one supervisor with a pen.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body className="min-h-screen">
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
