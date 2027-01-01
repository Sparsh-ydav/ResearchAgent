"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ASK_TO_SIGN_IN, SAVE_NOW, SIGNED_IN_AGAIN, SIGNED_OUT, newsChannel } from "./news";
import { watchRequests } from "./page-requests";
import { onSessionChange, sessionCookies, whoIsHere } from "./session-client";
import { LeaveDialog, SignedOutDialog, type Leaving } from "./session-dialogs";
import { mustAsk, nextStanding, retryIn, type Standing } from "./standing";
import { unsavedEdits } from "./unsaved";

const ALIVE: Standing = { is: "alive" };
/** How long signing out waits for the last edits to reach the server. */
const SAVE_PATIENCE = 6_000;

const say = (event: string) => window.dispatchEvent(new Event(event));

/**
 * Notices when a session ends or changes hands while a page is open, and keeps the page and its words
 * until the same person is signed in again. It looks when the window gets the focus or the network,
 * when Supabase's client or another tab reports a change, and when our server refuses a request.
 */
export function SessionWatch({ userId, email }: { userId: string; email: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [standing, setStanding] = useState<Standing>(ALIVE);
  const [shown, setShown] = useState(true);
  const [welcome, setWelcome] = useState(false);
  const [leaving, setLeaving] = useState<Leaving | null>(null);

  // The sign-in pages say what is going on themselves.
  const quiet = /^\/(login|guest)(\/|$)/.test(pathname);
  const latest = useRef({ router, quiet });
  useEffect(() => {
    latest.current = { router, quiet };
  });

  useEffect(() => {
    let now = ALIVE;
    let stopped = false;
    let busy = false;
    let rerun = false;
    let doubts = false;
    let failures = 0;
    let confirmedAt = Date.now(); // the server has just made this page for this person
    let refused = false; // our server turned a request away
    let resentAt = -Infinity;
    let signedOutAt = -Infinity;
    let returnedAt = -Infinity;
    let refreshedFor = email;
    let seen = sessionCookies();
    let retry: ReturnType<typeof setTimeout> | undefined;
    let hideWelcome: ReturnType<typeof setTimeout> | undefined;
    const waiting = new Set<() => void>();

    function settle(next: Standing) {
      if (JSON.stringify(next) === JSON.stringify(now)) return;
      const back = next.is === "alive";
      now = next;
      setStanding(next);
      setShown(true);
      setWelcome(back);
      clearTimeout(hideWelcome);
      if (!back) {
        const forGood = !email || (next.is === "other" && next.sameAddress);
        window.dispatchEvent(new CustomEvent(SIGNED_OUT, { detail: forGood }));
        return;
      }
      returnedAt = Date.now();
      hideWelcome = setTimeout(() => setWelcome(false), 6_000);
      say(SIGNED_IN_AGAIN);
      latest.current.router.refresh();
    }

    async function check(doubt = false) {
      doubts ||= doubt;
      rerun = true;
      if (busy) return;
      busy = true;
      while (rerun && !stopped) {
        rerun = false;
        const thorough = mustAsk(now, doubts, confirmedAt, Date.now());
        doubts = false;
        seen = sessionCookies();
        const answer = await whoIsHere(thorough);
        if (stopped) return;
        clearTimeout(retry);
        if (answer.found === "no answer") {
          retry = setTimeout(() => void check(true), retryIn(++failures));
          continue;
        }
        failures = 0;
        if (thorough && answer.found === "someone") confirmedAt = Date.now();
        const was = now;
        settle(nextStanding(now, answer, { userId, email }, Date.now() - signedOutAt < 60_000));
        const resend = refused && was.is === "alive" && Date.now() - resentAt > 30_000;
        refused = false;
        if (now.is !== "alive") continue;
        // Signed in again before we noticed anything, so what was refused can be sent after all.
        if (resend) {
          resentAt = Date.now();
          say(SIGNED_IN_AGAIN);
        }
        waiting.forEach((go) => go());
        waiting.clear();
        // A guest who has added an address in another tab is no guest here either.
        if (answer.found === "someone" && answer.email !== refreshedFor) {
          refreshedFor = answer.email;
          latest.current.router.refresh();
        }
      }
      busy = false;
    }

    const news = newsChannel((item) => {
      if (item.kind === "waiting" || item.userId !== userId) return;
      if (item.kind === "signing out") signedOutAt = Date.now();
      else if (item.kind === "save now") say(SAVE_NOW);
      else if (now.is !== "alive" || Date.now() - returnedAt < 60_000) news.tell({ kind: "waiting", userId });
    });

    const unwatch = watchRequests({
      userId,
      onLapsed: () => {
        refused = true;
        void check(true);
      },
      untilSignedIn: () => (latest.current.quiet ? null : new Promise((go) => waiting.add(go))),
    });

    const unsubscribe = onSessionChange((event) => {
      if (event === "TOKEN_REFRESHED" && !document.hidden) void fetch("/auth/keep", { method: "POST" }).catch(() => {});
      // Later, because the client can't be asked anything from inside its own callback.
      setTimeout(() => void check(), 0);
    });

    // Signing in and out happens on the server, which only changes the cookie.
    const glance = setInterval(() => {
      if (sessionCookies() !== seen) void check();
    }, 2_000);

    const look = () => !document.hidden && void check();
    const lookHard = () => void check(true);
    const onPageShow = (event: PageTransitionEvent) => event.persisted && void check(true);
    const ask = () => {
      setShown(true);
      refused = true;
      void check(true);
    };

    /** Signing out waits for unsent edits, and warns a guest. */
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (form.getAttribute("action") !== "/auth/signout" || now.is !== "alive") return;
      const waits = unsavedEdits(userId).waiting;
      if (email && !waits) return news.tell({ kind: "signing out", userId });
      event.preventDefault();
      setLeaving({ next: String(new FormData(form).get("next") ?? ""), step: waits ? "saving" : "sure" });
    };

    window.addEventListener("focus", look);
    window.addEventListener("online", lookHard);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener(ASK_TO_SIGN_IN, ask);
    document.addEventListener("visibilitychange", look);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(hideWelcome);
      clearInterval(glance);
      news.close();
      unwatch();
      unsubscribe();
      window.removeEventListener("focus", look);
      window.removeEventListener("online", lookHard);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener(ASK_TO_SIGN_IN, ask);
      document.removeEventListener("visibilitychange", look);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [userId, email]);

  // Sends the last edits before signing out, from every tab.
  const saving = leaving?.step === "saving";
  useEffect(() => {
    if (!saving) return;
    const news = newsChannel(() => {});
    say(SAVE_NOW);
    news.tell({ kind: "save now", userId });
    const since = Date.now();
    const timer = setInterval(() => {
      const done = !unsavedEdits(userId).waiting;
      if (done || Date.now() - since > SAVE_PATIENCE) setLeaving((now) => now && { ...now, step: !done ? "stuck" : email ? "go" : "sure" });
    }, 250);
    return () => {
      clearInterval(timer);
      news.close();
    };
  }, [saving, userId, email]);

  const going = leaving?.step === "go";
  const next = leaving?.next ?? "";
  useEffect(() => {
    if (!going) return;
    const news = newsChannel(() => {});
    news.tell({ kind: "signing out", userId });
    news.close();
    // They have just said yes to this, so the browser needn't ask about unsaved edits again.
    window.addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), { capture: true });
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/auth/signout";
    const field = document.createElement("input");
    Object.assign(field, { type: "hidden", name: "next", value: next });
    form.append(field);
    document.body.append(form);
    form.submit();
  }, [going, next, userId]);

  return (
    <>
      {standing.is !== "alive" && !quiet && <SignedOutDialog standing={standing} owner={{ userId, email }} shown={shown} onShow={setShown} />}
      {leaving && !going && <LeaveDialog leaving={leaving} owner={{ userId, email }} onStep={(step) => setLeaving(step && { ...leaving, step })} />}
      <div role="status">{welcome && !quiet && <p className="session-strip">You&apos;re signed in again. Carry on where you were.</p>}</div>
    </>
  );
}
