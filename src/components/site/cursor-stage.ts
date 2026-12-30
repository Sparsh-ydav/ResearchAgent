import type { Dots } from "./figures";
import { liveDots, type LiveDots } from "./live-dots";

/**
 * Small figures in a list. Browsers allow only a few live canvases at once, so these stay pictures
 * until the mouse is on one; a canvas then stands in until its dots have closed up again.
 */
const MARGIN = 24;
const live = new Map<HTMLElement, { dots: LiveDots; canvas: HTMLCanvasElement }>();

function end(element: HTMLElement) {
  const entry = live.get(element);
  if (!entry) return;
  live.delete(element);
  (element.firstElementChild as HTMLElement).style.opacity = "";
  entry.canvas.remove();
  entry.dots.stop(true);
}

/** `element`'s first child is its still picture; `area` is what the mouse has to be over. */
export function wakeOnHover(element: HTMLElement, area: HTMLElement, figure: () => Dots) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  let kept: Dots | undefined;
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (!live.has(element)) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.cssText = `position:absolute;left:${-MARGIN}px;top:${-MARGIN}px;width:calc(100% + ${2 * MARGIN}px);height:calc(100% + ${2 * MARGIN}px);max-width:none;pointer-events:none`;
      element.append(canvas);
      const dots = liveDots(canvas, element, (kept ??= figure()), { reach: 22, onRest: () => end(element) });
      if (!dots) return canvas.remove();
      live.set(element, { dots, canvas });
      dots.point({ x: e.clientX, y: e.clientY });
      dots.paint();
      (element.firstElementChild as HTMLElement).style.opacity = "0";
    }
    live.get(element)!.dots.point({ x: e.clientX, y: e.clientY });
  };
  const leave = () => live.get(element)?.dots.point(null);
  area.addEventListener("pointermove", move, { passive: true });
  area.addEventListener("pointerleave", leave);
  return () => {
    area.removeEventListener("pointermove", move);
    area.removeEventListener("pointerleave", leave);
    end(element);
  };
}
