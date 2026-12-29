// Pure scoring helpers for test/eval.photos.test.ts. Nothing here prints or
// stores page text.
import { existsSync, readFileSync } from 'node:fs';
import { column, textOf, tokens, type Line } from '../src/passage';

/** Quote and dash styles unified, spaces collapsed. Case and punctuation stay. */
export const normalise = (s: string) => s.normalize('NFKC')
  .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/[‐‑‒–—―]/g, '-')
  .replace(/\s+/g, ' ').trim();

/** Words for the word error rate: case and punctuation do not count. */
export const plainWords = (s: string) => normalise(s).toLowerCase().replace(/['"]/g, '')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/** Fewest edits turning `truth` into any substring of `read` (Sellers): text
 *  before and after the passage costs nothing. */
export function substringDistance<T>(truth: ArrayLike<T>, read: ArrayLike<T>): number {
  const n = truth.length;
  // col[i] = cost of matching the first i truth items, ending at this read item
  const col = Array.from({ length: n + 1 }, (_, i) => i);
  let best = n;
  for (let j = 0; j < read.length; j++) {
    let diag = col[0];                    // col[0] stays 0: start anywhere
    for (let i = 1; i <= n; i++) {
      const up = col[i];
      col[i] = Math.min(diag + (truth[i - 1] === read[j] ? 0 : 1), up + 1, col[i - 1] + 1);
      diag = up;
    }
    if (col[n] < best) best = col[n];
  }
  return best;
}

/** Every way of joining what was read, end-of-line hyphens rejoined the way the
 *  app does it: all lines as the reader returned them, and each column in the
 *  app's own reading order. */
export function readStreams(lines: Line[]): string[] {
  const join = (order: number[]) => textOf(tokens(lines, order));
  return [...new Set([join(lines.map((_, i) => i)), ...lines.map((_, i) => join(column(lines, i)))])];
}

export interface Errors { edits: number; length: number; rate: number }

export function readingErrors(truth: string, lines: Line[]): { cer: Errors; wer: Errors } {
  const streams = readStreams(lines);
  const score = <T>(t: ArrayLike<T>, prep: (s: string) => ArrayLike<T>): Errors => {
    const edits = Math.min(t.length, ...streams.map((s) => substringDistance(t, prep(s))));
    return { edits, length: t.length, rate: t.length ? edits / t.length : 0 };
  };
  return { cer: score(normalise(truth), normalise), wer: score(plainWords(truth), plainWords) };
}

/** Word-overlap F1 between the proposed passage and the truth. */
export function passageF1(a: string, b: string) {
  const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const A = words(a), B = words(b);
  const pool = new Map<string, number>();
  B.forEach((w) => pool.set(w, (pool.get(w) ?? 0) + 1));
  let hit = 0;
  for (const w of A) { const n = pool.get(w) ?? 0; if (n) { hit++; pool.set(w, n - 1); } }
  return A.length && B.length ? (2 * hit) / (A.length + B.length) : 0;
}

/** Give each target at most one truth passage and each truth at most one
 *  target: as many pairs as possible, then the best total score; equal scores
 *  keep the top-to-bottom order. Returns, per truth, the target index or null. */
export function pairOneToOne(score: number[][], truths: number, targets: number): (number | null)[] {
  let best: (number | null)[] = Array(truths).fill(null);
  let bestValue = -1;
  const need = Math.min(truths, targets);
  const now: (number | null)[] = [];
  const used = new Set<number>();
  const walk = (i: number, value: number, paired: number) => {
    if (i === truths) {
      if (paired === need && value > bestValue) { bestValue = value; best = [...now]; }
      return;
    }
    for (let k = 0; k < targets; k++) {
      if (used.has(k)) continue;
      used.add(k); now[i] = k;
      walk(i + 1, value + score[i][k] + (i === k ? 1e-6 : 0), paired + 1);
      used.delete(k);
    }
    now[i] = null;
    walk(i + 1, value, paired);
  };
  walk(0, 0, 0);
  return best;
}

const DICT = '/usr/share/dict/words';
let dictionary: Set<string> | null = null;

function known(word: string) {
  dictionary ??= new Set(existsSync(DICT) ? readFileSync(DICT, 'utf8').toLowerCase().split('\n') : []);
  const forms = [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'),
    word.replace(/ed$/, ''), word.replace(/d$/, ''), word.replace(/ing$/, ''), word.replace(/ing$/, 'e'), word.replace(/ly$/, '')];
  return forms.some((f) => dictionary!.has(f));
}

/** Signs that a truth passage kept a reading error from the OCR it came from.
 *  Returns reason names only, never the text. A hint for the owner to check,
 *  not a verdict. */
export function suspiciousReasons(truth: string): string[] {
  const out = new Set<string>();
  if (/[&¢|{}<>\\~^_]/.test(truth)) out.add('stray-symbol');
  for (const token of normalise(truth).split(' ')) {
    const bare = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (/\p{L}\d|\d\p{L}/u.test(bare) && !/^\d+(st|nd|rd|th|s)$/i.test(bare)) out.add('digit-in-word');
    const halves = bare.toLowerCase().split('-');
    if (halves.length === 2 && halves[0].length >= 5 && /^(as|and|the|but|which|that|because)$/.test(halves[1])) out.add('dash-read-as-hyphen');
    const w = bare.toLowerCase();
    if (/^[a-z]{10,}$/.test(w) && !known(w) && dictionary!.size) {
      for (let i = 5; i <= w.length - 5; i++) if (dictionary!.has(w.slice(0, i)) && known(w.slice(i))) { out.add('two-words-joined'); break; }
    }
  }
  return [...out];
}
