"use client";

import { useEffect, useState, type RefObject } from "react";

type Waiting = HTMLFormElement & { early?: { by: HTMLElement | null } };

/** For a form that scripts send. Spread the result on the form; it is sent now if it was pressed too early (lib/early-submits.ts). */
export function useEarlySubmit(form: RefObject<HTMLFormElement | null>) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    const element = form.current as Waiting | null;
    if (!ready || !element?.early) return;
    const { by } = element.early;
    delete element.early;
    element.removeAttribute("data-sending");
    element.requestSubmit(by);
  }, [ready, form]);
  return ready ? {} : { "data-waits": "" };
}
