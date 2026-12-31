"use client";

import "./globals.css";
import { PageError } from "@/components/page-error";

/** The last resort: the page frame itself failed, so this brings its own. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body>
        <title>Something broke · ResearchMate</title>
        <main id="main" className="site flex min-h-screen flex-col">
          <PageError error={error} />
        </main>
      </body>
    </html>
  );
}
