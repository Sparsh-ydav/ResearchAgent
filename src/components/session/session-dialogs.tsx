"use client";

import { useEffect, useId, useRef, useState } from "react";
import { backToOpenPage } from "@/lib/redirect";
import { SignInForm } from "./sign-in-form";
import type { PageOwner, Standing } from "./standing";
import { unsavedEdits, wordsOnPage } from "./unsaved";
import "./session.css";

/** Most edits drawn as dots. Above that the number has to do. */
const MOST_DOTS = 160;

const CHECK = "Check your email";

const edits = (n: number) => (n === 1 ? "1 edit" : `${n.toLocaleString("en-GB")} edits`);

/** A dialog that stays until something is decided. `view` names what it shows; a new view is read out from its heading. */
function Dialog({ title, view, onClose, children }: { title: string; view: string; onClose(): void; children: React.ReactNode }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    // Not a button or field: someone may be in the middle of typing when this opens.
    heading.current?.focus();
  }, [view]);
  useEffect(() => {
    const element = dialog.current!;
    return () => element.close(); // gives the keyboard back to where it was
  }, []);

  return (
    <dialog
      ref={dialog}
      className="session-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 ref={heading} id={id} tabIndex={-1} className="session-title">
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </dialog>
  );
}

function Unsaved({ userId, guest }: { userId: string; guest?: boolean }) {
  const [now] = useState(() => unsavedEdits(userId));
  if (!now.waiting) return guest ? null : <p>Your saved work is safe, and what you typed on this page is still here.</p>;
  if (!now.kept) {
    return (
      <p className="font-bold">
        Your latest edits are only on this page, because this browser can&apos;t keep a copy. {guest ? "Copy them before you leave." : "Leave this page open until you have signed in."}
      </p>
    );
  }
  if (guest) return <p>{edits(now.edits)} from this account never reached the server.</p>;
  return (
    <div>
      <p>
        <strong>{edits(now.edits)}</strong> {now.edits === 1 ? "hasn't" : "haven't"} reached the server yet. {now.edits === 1 ? "It is" : "They are"} kept in this
        browser and saved as soon as you sign in again.
      </p>
      {now.edits > 0 && now.edits <= MOST_DOTS && (
        <p className="session-dots" aria-hidden="true">
          {Array.from({ length: now.edits }, (_, i) => (
            <span key={i} />
          ))}
        </p>
      )}
    </div>
  );
}

function CopyWords() {
  const [result, setResult] = useState("");
  async function copy() {
    const words = wordsOnPage();
    if (!words) return setResult("There is no text of yours on this page.");
    try {
      await navigator.clipboard.writeText(words);
      setResult("Copied. Paste it into a document or an email to keep it.");
    } catch {
      setResult("This browser didn't allow copying. Choose Look at the page, then select the text and copy it.");
    }
  }
  return (
    <div>
      <button type="button" className="btn-primary" onClick={copy}>
        Copy the text on this page
      </button>
      <p role="status" className="mt-2 font-bold">
        {result}
      </p>
    </div>
  );
}

type Props = { standing: Exclude<Standing, { is: "alive" }>; owner: PageOwner; shown: boolean; onShow(shown: boolean): void };

/** Over a page whose session is gone. The page stays as it is, and can be looked at. */
export function SignedOutDialog({ standing, owner, shown, onShow }: Props) {
  const [here] = useState(() => location.pathname + location.search + location.hash);
  const [sent, setSent] = useState(false);
  const [signInInstead, setSignInInstead] = useState(false);
  const { userId, email } = owner;
  const other = standing.is === "other" ? standing : null;

  if (!shown) {
    return (
      <div role="region" aria-label="Signed out" className="session-strip">
        <p>{other ? "Nothing on this page is saved: this browser is signed in to another account." : "You're signed out. Nothing new is saved for now."}</p>
        <button type="button" className="btn-secondary" onClick={() => onShow(true)}>
          {email && !other ? "Sign in again" : "What you can do"}
        </button>
      </div>
    );
  }

  const look = (
    <button type="button" className="btn-secondary" onClick={() => onShow(false)}>
      Look at the page
    </button>
  );
  const signIn = email && (
    <SignInForm next={backToOpenPage(here)} address={email} inDialog onSent={(to) => setSent(!!to)}>
      {look}
    </SignInForm>
  );

  if (other) {
    const who = other.email ?? "a new guest";
    return (
      <Dialog title={sent ? CHECK : other.sameAddress ? "This page is from your old account" : "Another account is signed in"} view={sent ? "sent" : signInInstead ? "other-form" : "other"} onClose={() => onShow(false)}>
        {other.sameAddress ? (
          <p>
            <strong className="[overflow-wrap:anywhere]">{other.email}</strong> has a new account. This page belongs to the one before it, so its
            words can&apos;t be saved any more. Copy them if you need them.
          </p>
        ) : (
          <p className="[overflow-wrap:anywhere]">
            This browser is now signed in as <strong>{who}</strong>. This page belongs to{" "}
            {email ? <strong>{email}</strong> : "the guest account that was used before"}, so nothing on it is saved, and nothing is saved in the wrong
            name.
          </p>
        )}
        {signInInstead && signIn ? (
          signIn
        ) : (
          <>
            <CopyWords />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              {/* A full page load: nothing of this page may be left. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/projects" className="btn-outline">
                Open the other account&apos;s projects
              </a>
              {email && !other.sameAddress && (
                <button type="button" className="btn-secondary max-w-full whitespace-normal! text-left [overflow-wrap:anywhere]" onClick={() => setSignInInstead(true)}>
                  Sign in as {email} again
                </button>
              )}
              {look}
            </div>
          </>
        )}
      </Dialog>
    );
  }

  if (!email) {
    return (
      <Dialog title="This guest account has ended" view="guest" onClose={() => onShow(false)}>
        <p>
          A guest account lives in one browser and can&apos;t be signed in to again. Its projects can&apos;t be opened any more, and we&apos;re sorry about
          that. The text on this page is still here, so copy it now if you need it.
        </p>
        <Unsaved userId={userId} guest />
        <CopyWords />
        <p>
          An account with an email address doesn&apos;t end like this. Work in a guest account comes with you when you sign in, as long as you do it
          before the guest account ends.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <a href="/login" className="btn-outline">
            Sign in with email
          </a>
          <a href="/guest?next=/projects" className="btn-secondary">
            Start as a new guest
          </a>
          {look}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={sent ? CHECK : standing.is === "ended" && standing.onPurpose ? "You signed out" : "You’ve been signed out"} view={sent ? "sent" : "ended"} onClose={() => onShow(false)}>
      {!sent && (
        <>
          <p>
            {standing.is === "ended" && standing.onPurpose ? "You signed out in another tab. " : "Your session has ended. "}
            Sign in again and this page carries on where you were.
          </p>
          <Unsaved userId={userId} />
        </>
      )}
      {signIn}
      {sent ? (
        <div className="flex flex-wrap items-center gap-x-6 border-t-2 border-ink pt-3">
          <p className="w-full">This page is waiting. It carries on by itself once you&apos;re signed in.</p>
          {look}
        </div>
      ) : (
        <p className="border-t-2 border-ink pt-3">
          <a href="/login" className="btn-secondary">
            Use another account
          </a>
        </p>
      )}
    </Dialog>
  );
}

/** "go" means it is decided. */
export type Leaving = { next: string; step: "saving" | "stuck" | "sure" | "go" };

/** Between pressing Sign out and being signed out, when there is something to lose. */
export function LeaveDialog({ leaving, owner, onStep }: { leaving: Leaving; owner: PageOwner; onStep(step: Leaving["step"] | null): void }) {
  const stay = (
    <button type="button" className="btn-secondary" onClick={() => onStep(null)}>
      Stay signed in
    </button>
  );
  const close = () => onStep(null);

  if (leaving.step === "saving") {
    return (
      <Dialog title="Saving your last edits" view="saving" onClose={close}>
        <p>You&apos;ll be signed out as soon as they&apos;re saved.</p>
        {stay}
      </Dialog>
    );
  }

  const guest = !owner.email;
  return (
    <Dialog title={leaving.step === "stuck" ? "Some edits aren’t saved yet" : "Sign out of this guest account?"} view={leaving.step} onClose={close}>
      {leaving.step === "stuck" && !guest && (
        <p className="[overflow-wrap:anywhere]">
          They haven&apos;t reached the server. If you sign out now, they stay in this browser. They are saved when you next sign in here as{" "}
          <strong>{owner.email}</strong> and open the section. On a shared computer, try again first.
        </p>
      )}
      {guest && (
        <p>
          A guest account can&apos;t be signed in to again. Its projects{leaving.step === "stuck" && " and the edits that aren't saved yet"} can&apos;t be opened after this.
          To keep them, sign in with your email instead.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {leaving.step === "stuck" && (
          <button type="button" className="btn-primary" onClick={() => onStep("saving")}>
            Try to save again
          </button>
        )}
        <button type="button" className="btn-outline" onClick={() => onStep("go")}>
          Sign out anyway
        </button>
        {stay}
      </div>
    </Dialog>
  );
}
