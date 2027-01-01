import { PAGE_SESSION, PAGE_USER } from "@/lib/supabase/session";

type Options = {
  userId: string;
  /** The server says that this person is no longer signed in here. */
  onLapsed(): void;
  /** Settles once they are again. Null: this page has nothing to protect, so don't wait. */
  untilSignedIn(): Promise<void> | null;
};

/**
 * Puts the page's owner on every request to our own server, and reads its answer about the session
 * (see src/lib/supabase/middleware.ts). One place instead of a check in every form and list.
 *
 * Page data asked for with a lapsed session waits until the person is back, then is asked for again.
 * Next.js would otherwise leave the page, and an open editor with it.
 */
export function watchRequests({ userId, onLapsed, untilSignedIn }: Options): () => void {
  const before = window.fetch;

  const watched: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || url.pathname.startsWith("/auth/")) return before(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(PAGE_USER, userId);
    const send = () => before(input, { ...init, headers });
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

    for (let tries = 0; ; tries++) {
      const response = await send();
      if (!response.headers.has(PAGE_SESSION)) return response;
      onLapsed();
      const back = method === "GET" && tries < 3 ? untilSignedIn() : null;
      if (!back) return response;
      await back;
      init?.signal?.throwIfAborted();
    }
  };

  window.fetch = watched;
  return () => {
    // Something else may have wrapped it since; then this one stays, and only passes requests on.
    if (window.fetch === watched) window.fetch = before;
  };
}
