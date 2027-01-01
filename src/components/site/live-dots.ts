import { createField } from "./dot-field";
import type { Dots } from "./figures";

const TRAVEL_MS = 1900;
/** Left alone, a dot moves a quarter of a pixel in this time, so drawing more often shows nothing new. */
const DRIFT_MS = 48;
/** On a device that can't keep up, the drift is drawn this seldom at most. It slows down, but never stops. */
const SLOWEST_MS = 140;
/** Frames between two looks at whether the device keeps up. */
const LOOK = 24;

/**
 * Brings a canvas of dots to life: they drift, make room for the pointer, and fly when asked to.
 * Every live figure on the site runs through here, so they all behave alike.
 *
 * The page's own thread sends a handful of numbers per frame and the graphics card does the rest.
 * Nothing runs while the canvas is off screen or the tab is hidden.
 */
export function liveDots(
  canvas: HTMLCanvasElement,
  frame: HTMLElement,
  first: Dots,
  { reach = 60, onRest }: { reach?: number; onRest?: () => void } = {},
) {
  const field = createField(canvas, frame, first, reach);
  if (!field) return null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const state = { t: 1, time: 0, probe: [0, 0, 0] as [number, number, number] };
  let raf = 0;
  let last = 0;
  let visible = true;
  let target = 0;
  const shortest = field.weak ? SLOWEST_MS : DRIFT_MS;
  let gap = shortest;
  let late = 0;
  let drawn = 0;

  const loop = (now: number) => {
    const moving = state.t < 1 || target > 0 || state.probe[2] > 0.01;
    if (last && !moving && !calm.matches && visible && now - last < gap) {
      raf = requestAnimationFrame(loop);
      return;
    }
    const since = now - (last || now);
    last = now;
    // Drawing that keeps coming late is taking time from scrolling and typing, so it makes room for them.
    if (!moving && since > gap + 40) late++;
    if (++drawn >= LOOK) {
      if (late > LOOK / 3) gap = Math.min(SLOWEST_MS, gap * 1.6);
      else if (!late) gap = Math.max(shortest, gap / 1.25);
      drawn = late = 0;
    }
    const dt = Math.min(since, moving ? 50 : SLOWEST_MS + 40);
    state.t = calm.matches ? 1 : Math.min(1, state.t + dt / TRAVEL_MS);
    if (!calm.matches) state.time += dt / 1000;
    // The same easing at any refresh rate: 14% of the way each sixtieth of a second.
    state.probe[2] += ((calm.matches ? 0 : target) - state.probe[2]) * (1 - 0.86 ** (dt / 16.67));
    field.paint(state);
    raf = visible && !calm.matches ? requestAnimationFrame(loop) : 0;
    if (!target && state.probe[2] < 0.01) onRest?.();
  };
  const wake = () => {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(loop);
  };
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  });
  seen.observe(canvas);

  return {
    /** Draws the first frame at once, for swapping with a still picture. */
    paint: () => field.paint(state),
    go(from: Dots, to: Dots) {
      field.go(from, to);
      state.t = 0;
      wake();
    },
    /** Pointer position in the viewport, or null once it has gone. */
    point(to: { x: number; y: number } | null) {
      target = to ? 1 : 0;
      if (!to) return;
      const box = canvas.getBoundingClientRect();
      state.probe[0] = to.x - box.left;
      state.probe[1] = to.y - box.top;
    },
    strength: () => state.probe[2],
    /** `free` also returns the graphics memory; the canvas can't be used again after that. */
    stop(free = false) {
      cancelAnimationFrame(raf);
      raf = -1; // nothing can wake it again
      resize.disconnect();
      seen.disconnect();
      if (free) field.free();
    },
  };
}

export type LiveDots = NonNullable<ReturnType<typeof liveDots>>;

/** Follows the mouse anywhere over `area`, including on top of text that covers the dots. */
export function followPointer(area: HTMLElement, dots: LiveDots) {
  const move = (e: PointerEvent) => dots.point(e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : null);
  const leave = () => dots.point(null);
  area.addEventListener("pointermove", move, { passive: true });
  area.addEventListener("pointerleave", leave);
  return () => {
    area.removeEventListener("pointermove", move);
    area.removeEventListener("pointerleave", leave);
  };
}
