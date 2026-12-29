// Propose the passage a flag marks, from the page's OCR lines.
// TypeScript port of flagscan/phase0/passage.py.
//
// Rule from the owner's first audit (9 flags): the passage is the sentences
// that BEGIN on the flag line or the line just above it. A sentence that began
// further up is the run-up (context, not the quote). One- or two-word
// sentences ("How?") never anchor a passage. 7 of 9 matched exactly; the two
// misses ran long, never short, and the owner trims with the end handles.

export interface Word { text: string; conf: number; box: [number, number, number, number] }
export interface Line {
  text: string;
  conf: number;
  /** x0, y0, x1, y1 as fractions of the upright (text-horizontal) image */
  box: [number, number, number, number];
  /** centre of the first character/word: lines on a curved page overlap,
   *  but each starts on its own baseline */
  first?: [number, number];
  words?: Word[];
  /** which text block (page) of the photo the line was read from */
  block?: number;
}
export type Pos = [number, number];   // [line index, word index]
export interface Proposal { column: number[]; start: Pos; end: Pos; text: string }

const MAX_SENTENCES = 4;
const SENT_END = /[.!?。！？]["”’)\]」』]*$/;
export const CJK = /[㐀-鿿豈-﫿　-〿＀-￯]/;

export const wordsOf = (ln: Line) => (ln.words ? ln.words.map((w) => w.text) : ln.text.split(/\s+/).filter(Boolean));

/** Lines in the same column as lines[idx], in reading order. */
export function column(lines: Line[], idx: number): number[] {
  const [x0, , x1] = lines[idx].box;
  const w = x1 - x0;
  const out: number[] = [];
  lines.forEach((ln, i) => {
    const [a0, , a1] = ln.box;
    const overlap = Math.min(x1, a1) - Math.max(x0, a0);
    if (overlap > 0.5 * Math.min(w, a1 - a0)) out.push(i);
  });
  const startY = (i: number) => lines[i].first?.[1] ?? (lines[i].box[1] + lines[i].box[3]) / 2;
  return out.sort((a, b) => startY(a) - startY(b));
}

export interface Tok { li: number; wi: number; w: string }

export function tokens(lines: Line[], col: number[]): Tok[] {
  const out: Tok[] = [];
  for (const li of col) wordsOf(lines[li]).forEach((w, wi) => out.push({ li, wi, w }));
  return out;
}

/** Words read with a hyphen in the middle of a line ("domain-specific"), by their first part. */
const hyphenated = new WeakMap<Line[], Set<string>>();
function firstParts(lines: Line[]): Set<string> {
  let parts = hyphenated.get(lines);
  if (!parts) {
    parts = new Set(lines.flatMap(wordsOf).flatMap((w) => /^["“‘(]*([A-Za-z]{2,})-[A-Za-z]/.exec(w)?.[1].toLowerCase() ?? []));
    hyphenated.set(lines, parts);
  }
  return parts;
}

/** A hyphen at the end of a line is kept when the word has one of its own ("domain-" / "general"):
 *  the page shows the same first part hyphenated elsewhere, or it is one that nearly always is. */
export function keepsHyphen(word: string, next: string, lines?: Line[]): boolean {
  const first = /([A-Za-z]+)-$/.exec(word)?.[1].toLowerCase();
  if (!first) return false;
  if (/[A-Za-z]-[A-Za-z]+-$/.test(word)) return true;                        // "state-of-" / "the-art"
  if (first === 'self') return !/^(ish|less|hood|same)/.test(next);
  if (first === 'well') return !/^(ness|ington|ing|ed)/.test(next);
  return !!lines && first.length > 3 && !/^(anti|inter|over|post|semi|super|trans|under|after|back|counter|fore|multi)$/.test(first)
    && next.length > 3 && firstParts(lines).has(first);
}

/** Join words: re-join a hyphen split across lines; no spaces inside Chinese. */
export function textOf(toks: Tok[], lines?: Line[]): string {
  let out = '';
  toks.forEach((t, k) => {
    if (!out) { out = t.w; return; }
    const prev = toks[k - 1];
    if (out.endsWith('-') && prev.li !== t.li && /^[a-z]/.test(t.w)) out = (keepsHyphen(prev.w, t.w, lines) ? out : out.slice(0, -1)) + t.w;
    else if (CJK.test(out.slice(-1)) && CJK.test(t.w[0])) out += t.w;
    else out += ' ' + t.w;
  });
  return out;
}

/** Lines much shorter than the column's usual width: headings and paragraph
 *  ends. Both end a passage, punctuated or not. */
export function shortLines(lines: Line[], col: number[]): Set<number> {
  const widths = col.map((i) => lines[i].box[2] - lines[i].box[0]).sort((a, b) => a - b);
  const usual = widths.length ? widths[Math.floor((widths.length * 3) / 4)] : 0;
  return new Set(col.filter((i) => lines[i].box[2] - lines[i].box[0] < 0.6 * usual));
}

/** Sentence spans as [start, end] token indices, end inclusive. */
export function sentences(toks: Tok[], breaks: Set<number> = new Set()): [number, number][] {
  const spans: [number, number][] = [];
  let start = 0;
  toks.forEach((t, k) => {
    const lastOnLine = k + 1 === toks.length || toks[k + 1].li !== t.li;
    // "etc. and", "'What?' she said", or a "d" misread as "!" at the page curl
    const goesOn = k + 1 < toks.length && /^\p{Ll}/u.test(toks[k + 1].w);
    if ((SENT_END.test(t.w) && !goesOn) || (lastOnLine && breaks.has(t.li) && !/[A-Za-z]-$/.test(t.w))) {   // a split word never ends a paragraph
      spans.push([start, k]);
      start = k + 1;
    }
  });
  if (start < toks.length) spans.push([start, toks.length - 1]);
  return spans;
}

export function propose(lines: Line[], idx: number): Proposal | null {
  const col = column(lines, idx);
  const toks = tokens(lines, col);
  const onLine = toks.flatMap((t, k) => (t.li === idx ? [k] : []));
  if (!onLine.length) return null;
  const sents = sentences(toks, shortLines(lines, col));
  let hit = sents.flatMap(([a, b], n) => (b >= onLine[0] && a <= onLine[onLine.length - 1] ? [n] : []));
  const fl = col.indexOf(idx);
  const row = new Map(col.map((li, n) => [li, n]));
  const beginsNear = (n: number) => {
    const [a, b] = sents[n];
    const r = row.get(toks[a].li)!;
    return fl - 1 <= r && r <= fl && b - a + 1 > 2;
  };
  const near = hit.filter(beginsNear);
  if (near.length) hit = range(near[0], near[near.length - 1]);
  else hit = hit.slice(0, 1);           // the flag line sits inside one long sentence
  hit = hit.slice(0, MAX_SENTENCES);
  const s = sents[hit[0]][0], e = sents[hit[hit.length - 1]][1];
  return {
    column: col,
    start: [toks[s].li, toks[s].wi],
    end: [toks[e].li, toks[e].wi],
    text: textOf(toks.slice(s, e + 1)),
  };
}

/** Text between two positions of a column (inclusive), for the owner's edits. */
export function spanText(lines: Line[], col: number[], start: Pos, end: Pos): string {
  const toks = tokens(lines, col);
  const at = (p: Pos) => toks.findIndex((t) => t.li === p[0] && t.wi === p[1]);
  let a = at(start), b = at(end);
  if (a < 0 || b < 0) return '';
  if (a > b) [a, b] = [b, a];
  return textOf(toks.slice(a, b + 1), lines);
}

/** Mean OCR word confidence (0..1) over a span. */
export function spanConfidence(lines: Line[], col: number[], start: Pos, end: Pos): number {
  const toks = tokens(lines, col);
  const at = (p: Pos) => toks.findIndex((t) => t.li === p[0] && t.wi === p[1]);
  const a = at(start), b = at(end);
  const cs: number[] = [];
  for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
    const t = toks[k];
    const w = lines[t.li].words?.[t.wi];
    cs.push(w ? w.conf : lines[t.li].conf);
  }
  return cs.length ? cs.reduce((x, y) => x + y, 0) / cs.length : 0;
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
