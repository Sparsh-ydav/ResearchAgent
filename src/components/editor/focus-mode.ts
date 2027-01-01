"use client";

import { useCallback, useSyncExternalStore } from "react";

const PREFIX = "researchmate:view:";
const values = new Map<string, boolean>(); // also when the browser's storage is blocked
const listeners = new Set<() => void>();

function read(key: string, fallback: boolean): boolean {
  if (!values.has(key)) {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(PREFIX + key);
    } catch {}
    values.set(key, stored === null ? fallback : stored === "yes");
  }
  return values.get(key)!;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** A choice about how the writing screen looks, kept in this browser. */
export function useRemembered(key: "focus" | "panel", fallback: boolean): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, () => read(key, fallback), () => fallback);
  const set = useCallback(
    (next: boolean) => {
      values.set(key, next);
      try {
        localStorage.setItem(PREFIX + key, next ? "yes" : "no");
      } catch {}
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return [value, set];
}

/** Whether the window is this wide or this narrow. `false` until the page runs in a browser. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (listener) => {
        const media = window.matchMedia(query);
        media.addEventListener("change", listener);
        return () => media.removeEventListener("change", listener);
      },
      [query],
    ),
    () => window.matchMedia(query).matches,
    () => false,
  );
}
