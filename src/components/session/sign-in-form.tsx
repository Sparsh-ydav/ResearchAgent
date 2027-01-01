"use client";

import { useEffect, useId, useRef, useState } from "react";

export type SendResult = { sentTo?: string; error?: string; /** The address is the problem. */ field?: boolean; /** Seconds until another email can be asked for. */ wait?: number };

/** Supabase sends one address at most one email a minute. */
const PAUSE = 60;
const REMEMBERED = "researchmate:address";

const remembered = () => {
  try {
    return localStorage.getItem(REMEMBERED) ?? "";
  } catch {
    return "";
  }
};

function remember(email: string | null) {
  try {
    if (email) localStorage.setItem(REMEMBERED, email);
    else localStorage.removeItem(REMEMBERED);
  } catch {}
}

type Props = {
  /** The page the link in the email leads to. */
  next: string;
  /** The only address that helps here. Without it, the person types one. */
  address?: string;
  /** Offers to remember the address in this browser. */
  canRemember?: boolean;
  button?: string;
  /** The dialog has its own heading. */
  inDialog?: boolean;
  /** Called once an email is on its way, and again with null when the person goes back to the form. */
  onSent?(to: string | null): void;
  children?: React.ReactNode;
};

/** Asks for a sign-in email, then explains what to do with it. Used on the sign-in page and over an open page. */
export function SignInForm({ next, address, canRemember, button = "Email me a sign-in link", inDialog, onSent, children }: Props) {
  const id = useId();
  const [email, setEmail] = useState(address ?? "");
  const [keep, setKeep] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<SendResult | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [wait, setWait] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const before = canRemember && remembered();
    if (!before) return;
    setEmail((now) => now || before);
    setKeep(true);
  }, [canRemember]);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    if (sentTo) heading.current?.focus();
  }, [sentTo]);

  async function send() {
    if (sending || (sentTo && wait)) return;
    setSending(true);
    setProblem(null);
    const form = new FormData();
    form.set("email", email);
    form.set("next", next);
    let result: SendResult;
    try {
      const response = await fetch("/auth/send", { method: "POST", body: form });
      result = response.ok ? ((await response.json()) as SendResult) : { error: "We couldn't send the sign-in email. Please try again in a minute." };
    } catch {
      result = { error: "We couldn't reach the server. Check your connection and try again." };
    }
    setSending(false);
    if (result.wait) setWait(result.wait);
    if (!result.sentTo) {
      setProblem(result);
      if (result.field) field.current?.focus();
      return;
    }
    if (canRemember) remember(keep ? result.sentTo : null);
    if (sentTo) setAgain((n) => n + 1);
    setSentTo(result.sentTo);
    setWait(PAUSE);
    onSent?.(result.sentTo);
  }

  const status = (
    <div role="status" id={`${id}-problem`} className="[overflow-wrap:anywhere]">
      {problem?.error && <p className="font-bold text-red-800">{problem.error}</p>}
      {!problem && again > 0 && <p className="font-bold text-green-900">{again === 1 ? "Sent again." : `Sent ${again + 1} times.`} Use the newest email.</p>}
    </div>
  );

  if (sentTo) {
    return (
      <div className="space-y-4">
        {!inDialog && (
          <h2 ref={heading} tabIndex={-1} className="part-title mb-3! outline-none">
            Check your email
          </h2>
        )}
        <p className="[overflow-wrap:anywhere]">
          We sent a sign-in link to <strong>{sentTo}</strong>. It works once, for one hour.
        </p>
        <p>
          <strong>Open it in this browser.</strong> A link opened on your phone, or in another browser, doesn&apos;t sign you in here. If your
          email opens elsewhere, copy the link and paste it into this browser.
        </p>
        <p>Nothing after a few minutes? Look in your spam folder.</p>
        {status}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <button type="button" className="btn-outline aria-disabled:cursor-not-allowed aria-disabled:opacity-60" aria-disabled={sending || wait > 0 || undefined} onClick={send}>
            <span className="tabular-nums">{sending ? "Sending…" : wait > 0 ? `Send it again in ${wait} s` : "Send it again"}</span>
          </button>
          {!address && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSentTo(null);
                setAgain(0);
                setProblem(null);
                setWait(0);
                onSent?.(null);
                requestAnimationFrame(() => field.current?.select());
              }}
            >
              Wrong address? Change it
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div>
        <label htmlFor={`${id}-email`} className="label">
          Email address
        </label>
        <input
          ref={field}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          readOnly={!!address}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="input mt-1 read-only:bg-ground"
          aria-invalid={problem?.field || undefined}
          aria-describedby={`${id}-problem`}
        />
      </div>
      {canRemember && (
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-ink"
            checked={keep}
            onChange={(event) => {
              setKeep(event.target.checked);
              if (!event.target.checked) remember(null);
            }}
          />
          Remember this address in this browser
        </label>
      )}
      {status}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="submit" aria-disabled={sending || undefined} className="btn-primary max-w-full aria-disabled:cursor-wait aria-disabled:opacity-60">
          {sending ? "Sending…" : button}
        </button>
        {children}
      </div>
    </form>
  );
}
