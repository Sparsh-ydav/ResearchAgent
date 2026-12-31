import Link from "next/link";
import { getUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user } = await getUser();

  return (
    <div className="site flex min-h-screen flex-col">
      <header className="masthead flex-wrap gap-y-0!">
        <Link href={user ? "/projects" : "/"} className="flex min-h-11 items-center font-display text-2xl font-bold tracking-[-0.02em]">
          ResearchMate
        </Link>
        {user && (
          <nav aria-label="Account" className="flex flex-wrap items-center gap-x-6">
            <span className="[overflow-wrap:anywhere]">
              {user.is_anonymous ? (
                "Guest (temporary account in this browser)"
              ) : (
                <Link href="/account" className="underline-offset-4 hover:underline">
                  {user.email}
                </Link>
              )}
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
