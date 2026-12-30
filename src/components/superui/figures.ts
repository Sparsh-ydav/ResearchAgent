/**
 * Eight kinds of research figure, each drawn from the same dots. One dot stands for one word of a
 * paper. Everything is computed from a seed, so a figure is identical on every visit.
 * Coordinates live in a 1000 × 760 box.
 */
export const W = 1000;
export const H = 760;

/** Pigments appear only in data. `ink` is also the text colour. */
export const PIGMENTS = ["#2340e0", "#f2452d", "#f5ad00", "#00a287", "#0f1430"] as const;
const [BLUE, RED, OCHRE, TEAL, INK] = [0, 1, 2, 3, 4];

export type Dots = { x: Float32Array; y: Float32Array; r: Float32Array; c: Uint8Array };
type Put = (x: number, y: number, r: number, c: number) => void;

/** Small seeded generator (mulberry32). */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (rnd: () => number) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Papers in the citation network: also used to draw the lines between them. */
export function network(seed: number) {
  const rnd = random(seed * 7 + 3);
  const camps = [
    { x: 215, y: 215, c: BLUE },
    { x: 770, y: 190, c: RED },
    { x: 800, y: 575, c: TEAL },
    { x: 300, y: 590, c: OCHRE },
  ];
  const nodes: { x: number; y: number; r: number; c: number; camp: number }[] = [];
  for (let tries = 0; nodes.length < 44 && tries < 4000; tries++) {
    const camp = nodes.length % 4;
    const r = nodes.length < 4 ? 74 - camp * 7 : 9 + 34 * rnd() ** 2.4;
    const spread = nodes.length < 4 ? 0 : 1;
    const x = camps[camp].x + normal(rnd) * 118 * spread;
    const y = camps[camp].y + normal(rnd) * 98 * spread;
    if (x < r + 8 || x > W - r - 8 || y < r + 8 || y > H - r - 8) continue;
    if (nodes.some((n) => Math.hypot(n.x - x, n.y - y) < n.r + r + 9)) continue;
    nodes.push({ x, y, r, c: camps[camp].c, camp });
  }
  const links: [number, number][] = [];
  nodes.forEach((n, i) => {
    if (i >= 4) links.push([i, n.camp]);
    if (i >= 8 && rnd() < 0.55) links.push([i, 4 + Math.floor(rnd() * (i - 4))]);
  });
  return { nodes, links };
}

const PEAKS = [
  { x: 345, y: 330, s: 150, h: 1 },
  { x: 700, y: 455, s: 118, h: 0.74 },
];
const height = (x: number, y: number, wobble: number) =>
  PEAKS.reduce((sum, p) => sum + p.h * Math.exp(-((x - p.x) ** 2 / 1.5 + (y - p.y) ** 2) / (2 * p.s ** 2)), 0) +
  0.045 * Math.sin(x / 61 + wobble) * Math.cos(y / 47 - wobble);

export const SWARMS = [505, 395, 440, 300, 215];
export const STUDIES = [-0.42, 0.12, -0.2, 0.3, -0.08, 0.2, -0.3, 0.06];

const draw: ((n: number, rnd: () => number, seed: number, put: Put) => void)[] = [
  // Abstract: every word packed into one disc, sunflower order.
  (n, _rnd, seed, put) => {
    const arms = 13 + (seed % 3) * 8;
    for (let i = 0; i < n; i++) {
      const t = Math.sqrt((i + 0.5) / n);
      const a = i * GOLDEN;
      put(500 + Math.cos(a) * t * 366, 380 + Math.sin(a) * t * 366, 2.1 + 2.1 * t, [BLUE, BLUE, RED, OCHRE, TEAL][Math.floor((i % arms) / (arms / 5))]);
    }
  },
  // Introduction: a funnel, from everything known to one question.
  (n, rnd, _seed, put) => {
    for (let i = 0; i < n; i++) {
      const t = 1 - Math.sqrt(1 - rnd() * 0.985);
      const half = 470 * (1 - t) ** 1.55 + 5;
      const lane = Math.round((rnd() * 2 - 1) * 15) / 15;
      put(500 + lane * half + normal(rnd) * 2.2, 26 + t * 712, 3.1 - t * 0.7, t > 0.72 ? RED : Math.abs(lane) > 0.62 ? TEAL : Math.abs(lane) > 0.28 ? BLUE : OCHRE);
    }
  },
  // Literature review: a citation network, four schools of thought and a gap.
  (n, _rnd, seed, put) => {
    const { nodes } = network(seed);
    const area = nodes.reduce((sum, p) => sum + p.r ** 2, 0);
    let used = 0;
    nodes.forEach((p, k) => {
      const count = k === nodes.length - 1 ? n - used : Math.round((n * p.r ** 2) / area);
      for (let i = 0; i < count && used < n; i++, used++) {
        const t = Math.sqrt((i + 0.5) / count);
        put(p.x + Math.cos(i * GOLDEN) * t * p.r, p.y + Math.sin(i * GOLDEN) * t * p.r, 2.5, p.c);
      }
    });
    while (used++ < n) put(nodes[0].x, nodes[0].y, 2.5, nodes[0].c);
  },
  // Methodology: a population on a grid, with the sampled plots lifted out.
  (n, _rnd, seed, put) => {
    const rnd = random(seed * 11 + 5);
    const cols = Math.round(Math.sqrt((n * W) / H));
    const rows = Math.ceil(n / cols);
    // Always 8 × 6 plots, whatever the resolution; draw nine without replacement.
    const all = Array.from({ length: 48 }, (_, i) => i);
    const chosen = new Map<number, number>();
    for (let k = 0; k < 9; k++) chosen.set(all.splice(Math.floor(rnd() * all.length), 1)[0], k % 4);
    const dx = 940 / cols;
    const dy = 700 / rows;
    for (let i = 0; i < n; i++) {
      const [cx, cy] = [i % cols, Math.floor(i / cols)];
      const pick = chosen.get(Math.floor((cx * 8) / cols) + 8 * Math.floor((cy * 6) / rows));
      const on = pick !== undefined;
      put(38 + cx * dx + (on ? -9 : 0), 40 + cy * dy + (on ? -9 : 0), on ? dx * 0.4 : dx * 0.13, on ? pick : INK);
    }
  },
  // Results: five swarms, one mark per observation.
  (n, rnd, _seed, put) => {
    const each = Math.ceil(n / 5);
    for (let g = 0, i = 0; g < 5; g++) {
      const bins = new Map<number, number>();
      const values = Array.from({ length: each }, () => SWARMS[g] + normal(rnd) * (62 - g * 5) + (rnd() < 0.12 ? normal(rnd) * 90 : 0));
      const step = 1000 / Math.sqrt(n) / 1.9;
      const binOf = (v: number) => Math.round(Math.min(712, Math.max(30, v)) / step);
      for (const v of values) bins.set(binOf(v), (bins.get(binOf(v)) ?? 0) + 1);
      // The fullest row of a swarm spans its lane; every other row is in proportion to it.
      const pitch = Math.min(step, 172 / Math.max(...bins.values()));
      const placed = new Map<number, number>();
      for (const v of values) {
        if (i++ >= n) return;
        const bin = binOf(v);
        const k = placed.get(bin) ?? 0;
        placed.set(bin, k + 1);
        put(118 + g * 192 + (k - (bins.get(bin)! - 1) / 2) * pitch, bin * step, step * 0.3, [INK, BLUE, TEAL, OCHRE, RED][g]);
      }
    }
  },
  // Discussion: a contour map. The higher the ground, the better supported the claim.
  (n, rnd, seed, put) => {
    const wobble = (seed % 7) * 0.9;
    const levels = 13;
    for (let i = 0; i < n; i++) {
      let [x, y, level] = [0, 0, 0];
      for (let tries = 0; tries < 30; tries++) {
        x = 20 + rnd() * 960;
        y = 20 + rnd() * 720;
        level = Math.min(levels, Math.max(1, Math.round(height(x, y, wobble) * levels)));
        const target = level / levels;
        for (let k = 0; k < 6; k++) {
          const f = height(x, y, wobble) - target;
          const gx = (height(x + 1, y, wobble) - height(x - 1, y, wobble)) / 2;
          const gy = (height(x, y + 1, wobble) - height(x, y - 1, wobble)) / 2;
          const g = Math.max(gx * gx + gy * gy, 4e-7);
          x -= Math.max(-14, Math.min(14, (f * gx) / g));
          y -= Math.max(-14, Math.min(14, (f * gy) / g));
        }
        if (x > 12 && x < 988 && y > 12 && y < 748 && Math.abs(height(x, y, wobble) - target) < 0.004) break;
      }
      put(Math.min(990, Math.max(10, x)), Math.min(750, Math.max(10, y)), 2.4 + level * 0.08, level > 9 ? RED : level > 6 ? OCHRE : level > 3 ? TEAL : BLUE);
    }
  },
  // Conclusion: a forest plot. Eight studies, one pooled estimate.
  (n, rnd, _seed, put) => {
    const per = Math.floor((n * 0.42) / STUDIES.length);
    let used = 0;
    STUDIES.forEach((m, k) => {
      const y = 44 + k * 55;
      const half = 105 + ((k * 53) % 90);
      const side = 9 + ((k * 29) % 11);
      for (let i = 0; i < per; i++, used++) {
        if (i < per * 0.42) put(500 + m * 480 + (i / (per * 0.42) - 0.5) * 2 * half, y, 2.2, INK);
        else put(500 + m * 480 + (rnd() * 2 - 1) * side, y + (rnd() * 2 - 1) * side, 2.6, k % 2 ? BLUE : TEAL);
      }
    });
    for (let i = used; i < n; i++) {
      const [a, b] = [rnd() * 2 - 1, rnd() * 2 - 1];
      put(500 + ((a + b) / 2) * 330 - 22, 606 + ((a - b) / 2) * 112, 3.1, RED);
    }
  },
  // References: a bibliography seen from across the room.
  (n, _rnd, seed, put) => {
    // Set the page once per type size and keep the largest size that uses every word.
    const set = (gap: number) => {
      const out: [number, number, number][] = [];
      const again = random(seed * 13 + 9);
      for (const left of [20, 525]) {
        let y = 20;
        for (let ref = 0; y < 742; ref++, y += gap * 1.5) {
          const lines = 2 + Math.floor(again() * 2);
          const author = 60 + again() * 120;
          for (let l = 0; l < lines && y < 742; l++, y += gap * 1.95) {
            const to = l === lines - 1 ? 130 + again() * 280 : 455;
            let word = 26 + again() * 60;
            for (let x = l ? 36 : 0; x < to; x += gap) {
              if ((word -= gap) < 0) word = 26 + again() * 60;
              else out.push([left + x, y, l === 0 && x < author ? [BLUE, RED, TEAL, OCHRE][ref % 4] : INK]);
            }
          }
        }
      }
      return out;
    };
    let gap = Math.sqrt((900 * 720 * 0.4) / n);
    let page = set(gap);
    for (let k = 0; k < 60 && page.length < n; k++) page = set((gap *= 0.97));
    for (let i = 0; i < n; i++) {
      // Skip evenly so the last column still reaches the foot of the page.
      const [x, y, c] = page[Math.floor((i * page.length) / n)];
      put(x, y, gap * 0.37, c);
    }
  },
];

export const FIGURE_COUNT = draw.length;
export const SEED_MAX = 997;

export function figure(kind: number, n: number, seed = 1): Dots {
  const dots: Dots = { x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), c: new Uint8Array(n) };
  let i = 0;
  // Smaller samples get larger dots, so a thumbnail reads as the same figure.
  const grow = Math.min(3.2, Math.sqrt(5000 / n));
  const selfSized = kind === 3 || kind === 4 || kind === 7;
  draw[kind](n, random(seed * 101 + kind), seed, (x, y, r, c) => {
    if (i >= n) return;
    dots.x[i] = x;
    dots.y[i] = y;
    dots.r[i] = selfSized ? r : r * grow;
    // Seeds also rotate the pigments, so two projects with the same kind of figure look different.
    dots.c[i++] = c === INK ? c : (c + seed - 1) % 4;
  });
  return dots;
}

/** Two discs that share a middle: a professor, a student, and the paper they have in common. */
export function overlap(n: number): Dots {
  const dots: Dots = { x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), c: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    const right = i % 2;
    const t = Math.sqrt((i + 0.5) / n);
    const a = (i >> 1) * GOLDEN;
    const [x, y] = [(right ? 655 : 345) + Math.cos(a) * t * 325, 380 + Math.sin(a) * t * 325];
    const shared = Math.hypot(x - (right ? 345 : 655), y - 380) < 325;
    dots.x[i] = x;
    dots.y[i] = y;
    dots.r[i] = shared ? 5.2 : 4;
    dots.c[i] = shared ? OCHRE : right ? RED : BLUE;
  }
  return dots;
}

/** A project's own figure: kind and seed both come from its id. */
export function figureForId(id: string): { kind: number; seed: number } {
  let h = 0x811c9dc5;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  h = (h ^ (h >>> 16) ^ (h >>> 8)) >>> 0;
  return { kind: h % FIGURE_COUNT, seed: 1 + ((h >>> 3) % SEED_MAX) };
}
