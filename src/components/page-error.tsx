"use client";

export function PageError({ error }: { error: Error & { digest?: string } }) {
  return (
    <div className="sheet grow">
      {/* A still picture: whatever broke, this page should need as little as possible. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/figure/6-1-large.svg" alt="" width={1000} height={760} className="sheet-figure" />
      <h1 className="giant sheet-title">Something broke</h1>
      <div className="sheet-work">
        <p role="alert" className="mb-6 max-w-[48ch]">
          We couldn&apos;t load this page. Your work is saved and nothing has been deleted. Please try again in a moment.
        </p>
        {/* Full page loads, because the app in this tab may be what broke. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
            Try again
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/projects" className="btn-secondary">
            Your projects
          </a>
          <a href="/help#problems" className="btn-secondary">
            Common problems
          </a>
        </div>
        {error.digest && (
          <p className="mt-6 text-base">
            If it keeps happening, tell{" "}
            <a href="/contact" className="font-bold underline underline-offset-4">
              the person who runs this site
            </a>{" "}
            and mention code {error.digest}.
          </p>
        )}
      </div>
    </div>
  );
}
