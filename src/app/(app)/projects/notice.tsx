"use client";

import { useEffect, useRef } from "react";

/** What just happened, at the top of the page it led to. Takes the focus, so a screen reader reads it out. */
export function Notice({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: false }), []);
  return (
    <div ref={box} tabIndex={-1} className="notice" data-testid="notice">
      {children}
    </div>
  );
}
