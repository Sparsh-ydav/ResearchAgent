import { H, PIGMENTS, W, type Dots } from "./figures";
import { openContext } from "./weak-device";

const VERTEX = `#version 300 es
in vec2 from; in vec2 to; in vec2 size; in vec2 tint; in float seed;
uniform vec4 box;      // figure box in css px: left, top, scale, dpr
uniform vec2 res; uniform float t; uniform float time; uniform vec3 probe; uniform float reach; uniform float swell;
uniform vec3 pigments[5];
out vec3 col; out float px;
void main(){
  float d=fract(seed*7.31), k=clamp((t*1.55-d*.55),0.,1.);
  float e=k<.5?4.*k*k*k:1.-pow(-2.*k+2.,3.)/2.;
  vec2 way=to-from, side=vec2(-way.y,way.x);
  vec2 p=mix(from,to,e)+side*sin(3.14159*e)*(fract(seed*3.77)-.35)*.55;
  p+=vec2(sin(time*.7+seed*41.),cos(time*.6+seed*67.))*1.25;
  // A slow swell runs through the figure. Neighbours move together, so its shapes hold.
  p+=vec2(sin(time*.55+p.y*.011),cos(time*.45+p.x*.009))*7.*swell;
  vec2 q=box.xy+p*box.z;
  // The pointer is a probe: dots make room for it.
  vec2 away=q-probe.xy; float dist=length(away)+.001;
  q+=away/dist*exp(-dist*dist/(2.*reach*reach))*reach*.7333*probe.z;
  float r=mix(size.x,size.y,e)*box.z;
  px=max(r,.55)*2.*box.w+1.5;
  gl_PointSize=px;
  gl_Position=vec4(q/res*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  col=mix(pigments[int(tint.x)],pigments[int(tint.y)],e);
}`;
const FRAGMENT = `#version 300 es
precision mediump float; in vec3 col; in float px; out vec4 o;
void main(){ float a=clamp((.5-length(gl_PointCoord-.5))*px-.25,0.,1.); o=vec4(col*a,a); }`;

export type FieldState = { t: number; time: number; probe: [number, number, number] };

/** GPU dots that travel between figures. Returns null when WebGL2 is unavailable. */
export function createField(canvas: HTMLCanvasElement, frame: HTMLElement, first: Dots, reach: number) {
  const n = first.x.length;
  const { gl, weak } = openContext(canvas);
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const seeds = Float32Array.from({ length: n }, (_, i) => (i * 0.61803398875) % 1);
  const buffers = Object.fromEntries(
    (["from", "to", "size", "tint", "seed"] as const).map((name) => {
      const buffer = gl.createBuffer();
      const at = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, name === "seed" ? 1 : 2, gl.FLOAT, false, 0, 0);
      return [name, buffer];
    }),
  );
  const upload = (name: string, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  };
  const pair = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    const out = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      out[i * 2] = a[i];
      out[i * 2 + 1] = b[i];
    }
    return out;
  };
  const loc = (name: string) => gl.getUniformLocation(program, name);
  const at = { box: loc("box"), res: loc("res"), t: loc("t"), time: loc("time"), probe: loc("probe"), swell: loc("swell") };
  gl.uniform3fv(
    loc("pigments"),
    PIGMENTS.flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)),
  );

  gl.uniform1f(loc("reach"), reach);

  const go = (from: Dots, to: Dots) => {
    upload("from", pair(from.x, from.y));
    upload("to", pair(to.x, to.y));
    upload("size", pair(from.r, to.r));
    upload("tint", pair(from.c, to.c));
  };
  upload("seed", seeds);
  go(first, first);

  const paint = ({ t, time, probe }: FieldState) => {
    const area = canvas.getBoundingClientRect();
    const fig = frame.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(area.width * dpr), Math.round(area.height * dpr)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const scale = Math.min(fig.width / W, fig.height / H);
    gl.uniform4f(at.box, fig.left - area.left, fig.top - area.top, scale, dpr);
    gl.uniform2f(at.res, area.width, area.height);
    gl.uniform1f(at.t, t);
    gl.uniform1f(at.time, time);
    gl.uniform1f(at.swell, Math.min(1, time / 3)); // grows from the still picture it replaces
    gl.uniform3f(at.probe, ...probe);
    gl.drawArrays(gl.POINTS, 0, n);
  };
  const free = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  return { go, paint, free, weak };
}
