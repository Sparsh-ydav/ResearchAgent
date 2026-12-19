import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { default: "ResearchMate", template: "%s · ResearchMate" },
  description: "Supervised research paper collaboration",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user } = await getUser();

  return (
    <html lang="en">
      <body className="min-h-screen">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2"
        >
          Skip to main content
        </a>
        <header className="border-b border-slate-300 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/projects" className="text-lg font-bold text-slate-900">
              ResearchMate
            </Link>
            {user && !user.is_anonymous && (
              <nav aria-label="Account" className="flex items-center gap-4 text-sm">
                <span className="text-slate-700">{user.email}</span>
                <form action="/auth/signout" method="post">
                  <button type="submit" className="btn-secondary px-3 py-1">
                    Sign out
                  </button>
                </form>
              </nav>
            )}
            {user?.is_anonymous && (
              <nav aria-label="Account" className="flex items-center gap-4 text-sm">
                <span className="text-slate-700">Guest (temporary account in this browser)</span>
                <Link href="/login" className="btn-secondary px-3 py-1">
                  Sign in with email
                </Link>
              </nav>
            )}
          </div>
        </header>
        <main id="main" className="mx-auto max-w-5xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
