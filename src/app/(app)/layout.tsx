import Link from "@/components/link";
import { SessionWatch } from "@/components/session/session-watch";
import { AccountMenu } from "@/components/site/account-menu";
import { SiteFooter } from "@/components/site/site-footer";
import { getUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { supabase, user } = await getUser();
  const { data: person } = user ? await supabase.from("users").select("display_name").eq("id", user.id).maybeSingle() : { data: null };
  const email = user?.email || null;

  return (
    <div className="site flex min-h-screen flex-col">
      <header className="masthead site-header">
        <Link href={user ? "/projects" : "/"} className="site-logo">
          ResearchMate
        </Link>
        <nav aria-label="Main" className="site-links">
          {user && <Link href="/projects">Projects</Link>}
          <Link href="/help">Help</Link>
        </nav>
        {user && (
          <nav aria-label="Account" className="site-account">
            {!email && (
              <Link href="/login" className="btn-secondary max-sm:hidden">
                Sign in with email
              </Link>
            )}
            <AccountMenu id={user.id} name={person?.display_name || email || "Guest"} email={email} />
          </nav>
        )}
      </header>
      <main id="main" className="flex grow flex-col">
        {children}
      </main>
      <SiteFooter />
      {user && <SessionWatch userId={user.id} email={user.email ?? null} />}
    </div>
  );
}
