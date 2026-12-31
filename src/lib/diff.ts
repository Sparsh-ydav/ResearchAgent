export type DiffPart = { op: "same" | "removed" | "added"; text: string };

/** Pairs of words compared exactly; about 2,000 words against 2,000 with their spaces. */
const EXACT = 4_000_000;

// Words, runs of space, and single marks. Chinese and Japanese don't put spaces between words, so
// there each character stands alone. Every character of the text lands in exactly one token.
const TOKEN = /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}\p{M}_])+|[^]/gu;

/**
 * What changed between two texts, word by word. The same and added parts together are exactly
 * `after`; the same and removed parts are exactly `before`.
 */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.match(TOKEN) ?? [];
  const b = after.match(TOKEN) ?? [];
  const kept = new Int32Array(a.length).fill(-1); // where each word of `a` went in `b`
  match(a, 0, a.length, b, 0, b.length, kept);
  return tidy(parts(a, b, kept));
}

function match(a: string[], a0: number, a1: number, b: string[], b0: number, b1: number, kept: Int32Array) {
  while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) kept[a0++] = b0++;
  while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) kept[--a1] = --b1;
  if (a0 === a1 || b0 === b1) return;
  if ((a1 - a0) * (b1 - b0) <= EXACT) return longestCommon(a, a0, a1, b, b0, b1, kept);

  // Too long to compare every pair. Line the texts up on words that each uses once, then compare
  // what lies between them. With none in common, the passage counts as rewritten.
  let from = a0;
  let to = b0;
  for (const [i, j] of [...anchors(a, a0, a1, b, b0, b1), [a1, b1]]) {
    // Without an anchor the last stretch is the whole passage again.
    if (i - from < a1 - a0 || j - to < b1 - b0) match(a, from, i, b, to, j, kept);
    if (i < a1) kept[i] = j;
    from = i + 1;
    to = j + 1;
  }
}

/** The usual table of longest common subsequences. */
function longestCommon(a: string[], a0: number, a1: number, b: string[], b0: number, b1: number, kept: Int32Array) {
  const n = a1 - a0;
  const w = b1 - b0 + 1;
  const best = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    const word = a[a0 + i];
    for (let j = w - 2; j >= 0; j--) {
      const at = i * w + j;
      best[at] = word === b[b0 + j] ? best[at + w + 1] + 1 : Math.max(best[at + w], best[at + 1]);
    }
  }
  for (let i = 0, j = 0; i < n && j < w - 1; ) {
    if (a[a0 + i] === b[b0 + j]) kept[a0 + i++] = b0 + j++;
    else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
    else j++;
  }
}

/** Words found exactly once on each side, in the longest run that is in the same order on both. */
function anchors(a: string[], a0: number, a1: number, b: string[], b0: number, b1: number): [number, number][] {
  const once = (words: string[], start: number, end: number) => {
    const at = new Map<string, number>();
    for (let i = start; i < end; i++) at.set(words[i], at.has(words[i]) ? -1 : i);
    return at;
  };
  const inB = once(b, b0, b1);
  const pairs: [number, number][] = [];
  for (const [word, i] of once(a, a0, a1)) {
    const j = inB.get(word) ?? -1;
    if (i >= 0 && j >= 0) pairs.push([i, j]);
  }
  pairs.sort((x, y) => x[0] - y[0]);

  // Longest increasing run of positions in b.
  const ends: number[] = [];
  const previous: number[] = [];
  pairs.forEach(([, j], k) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (pairs[ends[mid]][1] < j) low = mid + 1;
      else high = mid;
    }
    previous[k] = low ? ends[low - 1] : -1;
    ends[low] = k;
  });
  const run: [number, number][] = [];
  for (let k = ends.at(-1) ?? -1; k >= 0; k = previous[k]) run.push(pairs[k]);
  return run.reverse();
}

function parts(a: string[], b: string[], kept: Int32Array): DiffPart[] {
  const out: DiffPart[] = [];
  const add = (op: DiffPart["op"], words: string[], from: number, to: number) => {
    if (from < to) out.push({ op, text: words.slice(from, to).join("") });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const i0 = i;
    const j0 = j;
    while (i < a.length && kept[i] < 0) i++;
    j = i < a.length ? kept[i] : b.length;
    add("removed", a, i0, i);
    add("added", b, j0, j);
    const same = i;
    while (i < a.length && kept[i] === j) {
      i++;
      j++;
    }
    add("same", a, same, i);
  }
  return out;
}

/** Joins neighbouring rewrites that share only the space between them, so phrases read as phrases. */
function tidy(input: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  let removed = "";
  let added = "";
  const flush = () => {
    if (removed) out.push({ op: "removed", text: removed });
    if (added) out.push({ op: "added", text: added });
    removed = added = "";
  };
  input.forEach((part, k) => {
    if (part.op === "removed") removed += part.text;
    else if (part.op === "added") added += part.text;
    else if (removed && added && k < input.length - 1 && !part.text.trim()) {
      removed += part.text;
      added += part.text;
    } else {
      flush();
      out.push(part);
    }
  });
  flush();
  return out;
}
