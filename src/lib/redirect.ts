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
