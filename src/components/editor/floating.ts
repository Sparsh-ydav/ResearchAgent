"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";

type Spot = { from: number; to: number; prefer: "above" | "below" };

const GAP = 8;
const EDGE = 8;

/** The part of the window where text can be seen: below the bar that sticks to its top, above a phone's keyboard. */
function visibleArea(editor: Editor) {
  const screen = window.visualViewport;
  const threshold = editor.view.someProp("scrollThreshold");
  const bar = typeof threshold === "object" ? threshold.top - 10 : 0;
  const top = Math.max(screen?.offsetTop ?? 0, bar, editor.view.dom.getBoundingClientRect().top - 30);
  return { top, bottom: (screen?.offsetTop ?? 0) + (screen?.height ?? window.innerHeight), width: document.documentElement.clientWidth };
}

/** Keeps an element next to a passage of the text, inside the window, while the page scrolls or changes size. */
export function useFloating<T extends HTMLElement>(editor: Editor, spot: Spot | null) {
  const ref = useRef<T>(null);
  const latest = useRef(spot);

  function place() {
    const el = ref.current;
    const now = latest.current;
    if (!el || !now || editor.isDestroyed || now.to > editor.state.doc.content.size) return;
    const start = editor.view.coordsAtPos(now.from, 1);
    const end = now.to === now.from ? start : editor.view.coordsAtPos(now.to, -1);
    const area = visibleArea(editor);
    const { offsetWidth: width, offsetHeight: height } = el;

    const oneLine = end.top < start.bottom;
    const above = start.top - GAP - height;
    const below = end.bottom + GAP;
    const fitsAbove = above >= area.top;
    const fitsBelow = below + height <= area.bottom;
    // A passage taller than the window has no room at either end, so the element stays at the top of the view.
    const top = now.prefer === "above" ? (fitsAbove ? above : fitsBelow ? below : area.top) : fitsBelow || !fitsAbove ? below : above;
    const middle = now.prefer === "above" ? (oneLine ? (start.left + end.right) / 2 : start.left + width / 2) : start.left + width / 2;

    el.style.top = `${Math.round(top)}px`;
    el.style.left = `${Math.round(Math.max(EDGE, Math.min(middle - width / 2, area.width - width - EDGE)))}px`;
    el.style.visibility = end.bottom < area.top || start.top > area.bottom ? "hidden" : "visible";
  }

  useLayoutEffect(() => {
    latest.current = spot;
    place();
  });

  const shown = spot !== null;
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    const onMove = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    const screen = window.visualViewport;
    const resized = new ResizeObserver(onMove); // the text moves when something above it grows
    resized.observe(document.body);
    window.addEventListener("scroll", onMove, { capture: true, passive: true });
    window.addEventListener("resize", onMove);
    screen?.addEventListener("resize", onMove);
    screen?.addEventListener("scroll", onMove);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener("scroll", onMove, { capture: true });
      window.removeEventListener("resize", onMove);
      screen?.removeEventListener("resize", onMove);
      screen?.removeEventListener("scroll", onMove);
    };
    // `place` reads only refs and the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, editor]);

  return ref;
}
