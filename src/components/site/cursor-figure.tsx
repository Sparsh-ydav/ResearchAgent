"use client";

import { useEffect, useRef } from "react";
import { wakeOnHover } from "./cursor-stage";
import { PRINT, asPrinted } from "./dot-figure";
import { H, W, figure } from "./figures";
import { followPointer, liveDots } from "./live-dots";

/** Room around the figure for dots that drift or are pushed past its edge. */
const MARGIN = 90;

/**
 * A figure on an app page. It arrives as an image, so pages stay small enough to stream in one
 * piece and the figure shows even without WebGL; then it comes alive like the one on the front
 * page. Large figures drift and follow the mouse all the time, small ones while hovered.
 */
export function FigureImage({ kind, seed = 1, size, className = "" }: { kind: number; seed?: number; size: keyof typeof PRINT; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = box.current!;
    const picture = element.firstElementChild as HTMLElement;
    const dots = () => asPrinted(figure(kind, PRINT[size], seed));
    if (size === "small") return wakeOnHover(element, element.closest("li") ?? element, dots);

    const live = liveDots(canvas.current!, element, dots());
    if (!live) return;
    live.paint();
    picture.style.opacity = "0";
    const unfollow = followPointer(element.parentElement!, live);
    return () => {
      unfollow();
      live.stop();
      picture.style.opacity = "";
    };
  }, [kind, seed, size]);

  return (
    <span ref={box} className={`cursor-figure ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- next/image does not process SVG */}
      <img src={`/figure/${kind}-${seed}-${size}.svg`} alt="" width={W} height={H} />
      {size === "large" && (
        <canvas
          ref={canvas}
          className="pointer-events-none absolute max-w-none"
          style={{ left: -MARGIN, top: -MARGIN, width: `calc(100% + ${2 * MARGIN}px)`, height: `calc(100% + ${2 * MARGIN}px)` }}
        />
      )}
    </span>
  );
}
