/**
 * Turns an untrusted `next` value (a path, or an absolute URL echoed back by an auth email) into a
 * same-origin path. Anything pointing elsewhere falls back to `fallback`, which blocks open redirects.
 */
export function safeNextPath(next: string | null | undefined, siteUrl: string, fallback = "/projects"): string {
  if (!next) return fallback;
  let url: URL;
  try {
    url = new URL(next, siteUrl);
  } catch {
    return fallback;
  }
  const site = new URL(siteUrl);
  if (url.origin !== site.origin) return fallback;
  // Reject protocol-relative and backslash tricks that some browsers normalise to another host.
  if (/^\/[\\/]/.test(url.pathname)) return fallback;
  return url.pathname + url.search + url.hash;
}

/** Where sign-in emails send people. The page they were heading for travels in `next`. */
export function confirmUrl(next: string, siteUrl: string): string {
  return `${siteUrl}/auth/confirm?next=${encodeURIComponent(next)}`;
}

/**
 * The page to open once signed in. Our email template puts the whole confirm URL inside its own
 * `next`, so unwrap that once; never return the confirm route itself, which would loop.
 */
export function confirmDestination(next: string | null | undefined, siteUrl: string): string {
  let path = safeNextPath(next, siteUrl);
  if (path.startsWith("/auth/confirm")) path = safeNextPath(new URL(path, siteUrl).searchParams.get("next"), siteUrl);
  return path.startsWith("/auth/") ? "/projects" : path;
}
