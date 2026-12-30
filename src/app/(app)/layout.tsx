import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { paletteVars } from "@/components/superui/proof-marks";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user } = await getUser();

  return (
    <div className="su flex min-h-screen flex-col" style={paletteVars("query")}>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 bg-ink px-4 py-2 text-stock lg:px-8">
        <Link href="/projects" className="su-giant flex min-h-11 items-center text-xl sm:text-2xl">
          ResearchMate
        </Link>
        {user && (
          <nav aria-label="Account" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
            <span className="break-all">
              {user.is_anonymous ? "Guest (temporary account in this browser)" : user.email}
            </span>
            {user.is_anonymous ? (
              <Link href="/login" className="btn-secondary">
                Sign in with email
              </Link>
            ) : (
              <form action="/auth/signout" method="post">
                <button type="submit" className="btn-secondary">
                  Sign out
                </button>
              </form>
            )}
          </nav>
        )}
      </header>
      <main id="main" className="flex grow flex-col">
        {children}
      </main>
    </div>
  );
}
