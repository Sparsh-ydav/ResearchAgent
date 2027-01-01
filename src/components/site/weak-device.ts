const HOW: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false };

/**
 * A drawing context for dots, and whether the processor has to do the drawing. That is so on old
 * laptops and remote desktops without a usable graphics chip, where every redraw slows the page.
 * No depth or stencil buffer: nothing here uses them, and they take memory on every frame.
 */
export function openContext(canvas: HTMLCanvasElement): { gl: WebGL2RenderingContext | null; weak: boolean } {
  const gl = canvas.getContext("webgl2", { ...HOW, failIfMajorPerformanceCaveat: true });
  if (gl) return { gl, weak: false };
  document.documentElement.dataset.weak = ""; // the pictures stop swaying (site.css)
  return { gl: canvas.getContext("webgl2", HOW), weak: true };
}

let looked = false;
/** For pages that only have pictures: finds out once whether this device should leave them still. */
export function lookForWeakDevice() {
  if (looked) return;
  looked = true;
  openContext(document.createElement("canvas")).gl?.getExtension("WEBGL_lose_context")?.loseContext();
}
