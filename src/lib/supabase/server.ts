import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/database.types";
import { cookieOptions, findUser, patientFetch } from "./session";

/** No request to Supabase may hang a page. Files are streamed for as long as they take. */
const fetchInTime: typeof fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  return fetch(input, url.includes("/storage/v1/") ? init : { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) });
};

/** Supabase client for Server Components, Server Actions and Route Handlers, acting as the signed-in user. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(publicEnv.supabaseUrl(), publicEnv.supabaseKey(), {
    cookieOptions,
    global: { fetch: patientFetch(fetchInTime) },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are read-only there. The middleware refreshes sessions.
        }
      },
    },
  });
}

/**
 * Returns the verified user (checked against Supabase Auth, not just the cookie), or null if nobody is
 * signed in. If Supabase doesn't answer, this throws: "you're signed out" would be untrue, and autosave
 * and forms already try again after a failure.
 * The layout, the title and the page all ask; within one page view only the first call goes out.
 */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { user, ended, problem } = await findUser(supabase.auth);
  if (!user && !ended) throw new Error(`Supabase Auth didn't answer: ${problem}`);
  return { supabase, user };
});

/** The rows of a query, for pages. A failure shows the error page: it must never look like missing work. */
export function rows<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`Database: ${error.message}`);
  return data;
}
