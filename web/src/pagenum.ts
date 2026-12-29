// The printed page number. It sits at one end of the running head (top of the
// page) or in the footer (bottom), and the main read often garbles it: a
// lone short number in small caps company ("34" read as "54", "224" as
// "-—."). So each likely spot is cut out, enlarged and read again by a reader
// that only knows digits.
import type { Line } from './passage';
import { crop, type RGBA } from './vision/image';

/** A one-word reader limited to `chars` (digits when not given). */
export type Digits = (img: RGBA, chars?: string) => Promise<{ text: string; conf: number }>;
export const ROMAN_CHARS = 'ivxlcdm';

/** A printed page: a number, or a lowercase roman numeral (front matter). */
export type PageNo = number | string;

const ROMAN: [string, number][] = [['m', 1000], ['cm', 900], ['d', 500], ['cd', 400], ['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]];
export function toRoman(n: number): string {
  let s = '';
  for (const [r, v] of ROMAN) while (n >= v) { s += r; n -= v; }
  return s;
}
/** Value of a well-formed roman numeral (any case), else null. */
export function romanValue(s: string): number | null {
  const t = s.toLowerCase();
  if (!/^[ivxlcdm]{1,9}$/.test(t)) return null;
  let n = 0, i = 0;
  for (const [r, v] of ROMAN) while (t.startsWith(r, i)) { n += v; i += r.length; }
  return i === t.length && n > 0 && toRoman(n) === t ? n : null;
}
/** What the owner typed (or the reader found) as a page, or null. */
export function parsePage(raw: string): PageNo | null {
  const s = raw.trim().toLowerCase();
  if (/^[1-9]\d{0,3}$/.test(s)) return Number(s);
  return romanValue(s) !== null ? s : null;
}
/** Sort key: roman front matter before page 1. */
export const pageKey = (p: PageNo | null) => (p === null ? 1e6 : typeof p === 'number' ? p : romanValue(p)! - 1e4);
/** The page part of a quote id: 034, 224, xli, or XXX when unknown. */
export const pageIdPart = (p: PageNo | null) => (p === null ? 'XXX' : typeof p === 'number' ? String(p).padStart(3, '0') : p);

/** A lowercase roman numeral at the end of a head or footer line ("PROLOGUE
 *  xli"). Lowercase only: "CHAPTER XI" is a heading, not a page. */
export function romanPage(lines: Line[]): string | null {
  return romanSpot(lines)?.seen ?? null;
}

/** romanPage, with where the numeral is (a fraction box, when the read gave
 *  word boxes) so it can be read again. */
export function romanSpot(lines: Line[]): { seen: string; box?: [number, number, number, number] } | null {
  const byY = [...lines].sort((a, b) => a.box[1] - b.box[1]);
  for (const l of [...byY.slice(0, 2), ...byY.slice(-2)]) {
    const ws = (l.words ?? l.text.split(/\s+/).map((text) => ({ text, box: undefined })))
      .map((w) => ({ text: w.text.replace(/[.,;:·]/g, ''), box: w.box })).filter((w) => w.text);
    if (!ws.length || ws.length > 5) continue;
    for (const w of [ws[0], ws[ws.length - 1]]) {
      if (w.text === w.text.toLowerCase() && w.text.length >= 2 && romanValue(w.text) !== null) return { seen: w.text, box: w.box };
    }
  }
  return null;
}

/** Read a roman page numeral again with a reader that only knows its seven
 *  letters: the phone's text model drops a thin "l" ("xli" came back "xi").
 *  Null when the two reads disagree and neither is sure: a blank page number
 *  gets filled in, a wrong one gets saved. */
export async function rereadRoman(img: RGBA, spot: { seen: string; box?: [number, number, number, number] }, read: Digits): Promise<string | null> {
  if (!spot.box) return spot.seen;
  const [x0, y0, x1, y1] = [spot.box[0] * img.width, spot.box[1] * img.height, spot.box[2] * img.width, spot.box[3] * img.height];
  const hh = Math.max(4, y1 - y0);
  const c = crop(img, x0 - 0.6 * hh, y0 - 0.5 * hh, x1 + 0.6 * hh, y1 + 0.5 * hh);
  const f = Math.min(6, Math.max(1, 90 / c.height));
  const big = f > 1.05 ? enlarge(c, f) : c;
  const small = enlarge(c, Math.min(6, Math.max(1, 64 / c.height)));
  const best = [await read(big, ROMAN_CHARS), await read(stretch(big), ROMAN_CHARS), await read(small, ROMAN_CHARS)]
    .map((r) => ({ text: r.text.replace(/\s+/g, '').toLowerCase(), conf: r.conf }))
    .filter((r) => r.text.length >= 2 && romanValue(r.text) !== null)
    .sort((a, b) => b.conf - a.conf)[0];
  // a shorter read of the same letters only lost one ("xli" again as "li")
  if (!best || spot.seen.includes(best.text)) return spot.seen;
  return best.conf >= 60 ? best.text : null;
}

export interface Spot { box: [number, number, number, number]; seen: string; where: 'top' | 'bottom' }

/** Where a page number may be: the first and last word of the top two and
 *  bottom two lines (fractions of the image). Words the main read saw as
 *  ordinary words ("PROLOGUE", a roman "xli") are left out. */
export function numberSpots(lines: Line[]): Spot[] {
  const byY = [...lines].sort((a, b) => a.box[1] - b.box[1]);
  const pick: [Line, 'top' | 'bottom'][] = [];
  byY.slice(0, 2).forEach((l) => pick.push([l, 'top']));
  byY.slice(-2).forEach((l) => { if (!pick.some(([p]) => p === l)) pick.push([l, 'bottom']); });
  const spots: Spot[] = [];
  for (const [l, where] of pick) {
    const ws = l.words ?? [];
    if (!ws.length) continue;
    for (const w of ws.length > 1 ? [ws[0], ws[ws.length - 1]] : [ws[0]]) {
      const seen = w.text.trim();
      if (/^[A-Za-z]{2,}$/.test(seen.replace(/[’'.,:;]/g, '')) && !/\d/.test(seen)) continue;
      if (seen.length > 6 || w.box[2] - w.box[0] > 0.12) continue;
      spots.push({ box: w.box, seen, where });
    }
  }
  return spots;
}

/** Bilinear enlargement (the digit reader wants letters ~60–80 px tall). */
export function enlarge(p: RGBA, f: number): RGBA {
  const W = Math.max(1, Math.round(p.width * f)), H = Math.max(1, Math.round(p.height * f));
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(p.height - 1, Math.max(0, (y + 0.5) / f - 0.5));
    const y0 = Math.floor(sy), y1 = Math.min(p.height - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(p.width - 1, Math.max(0, (x + 0.5) / f - 0.5));
      const x0 = Math.floor(sx), x1 = Math.min(p.width - 1, x0 + 1), fx = sx - x0;
      for (let c = 0; c < 4; c++) {
        const a = p.data[(y0 * p.width + x0) * 4 + c], b = p.data[(y0 * p.width + x1) * 4 + c];
        const d = p.data[(y1 * p.width + x0) * 4 + c], e = p.data[(y1 * p.width + x1) * 4 + c];
        out[(y * W + x) * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
      }
    }
  }
  return { data: out, width: W, height: H };
}

export interface Candidate { img: RGBA; seen?: string; where: 'top' | 'bottom' | 'side' }

/** Cut each line-end spot out of the image the main read saw. */
export function lineCandidates(img: RGBA, lines: Line[]): Candidate[] {
  return numberSpots(lines).map((s) => {
    const [x0, y0, x1, y1] = [s.box[0] * img.width, s.box[1] * img.height, s.box[2] * img.width, s.box[3] * img.height];
    const hh = Math.max(4, y1 - y0);
    return { img: crop(img, x0 - 0.6 * hh, y0 - 0.5 * hh, x1 + 0.6 * hh, y1 + 0.5 * hh), seen: s.seen, where: s.where };
  });
}

/** Small isolated groups of ink around a text block, at view scale: where a
 *  number in the margin (top, bottom, or halfway down either side) would be.
 *  `ink` and `page` are the detector's masks, `own` the block (grown), and
 *  [x0, y0, x1, y1] the block's box. Returns boxes in view px, nearest first. */
export function marginBlobs(ink: Uint8Array, page: Uint8Array, own: Uint8Array, w: number, h: number,
  box: [number, number, number, number], k: number, max = 6): [number, number, number, number][] {
  const [bx0, by0, bx1, by1] = box;
  const rx0 = Math.max(0, Math.round(bx0 - 0.12 * w)), rx1 = Math.min(w - 1, Math.round(bx1 + 0.12 * w));
  const ry0 = Math.max(0, Math.round(by0 - 0.1 * h)), ry1 = Math.min(h - 1, Math.round(by1 + 0.1 * h));
  // merge the digits of one number: grow each ink pixel sideways a little
  const gap = Math.max(1, Math.round(4 * k));
  const m = new Uint8Array(w * h);
  for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
    const i = y * w + x;
    if (!ink[i] || own[i] || !page[i]) continue;
    for (let d = -gap; d <= gap; d++) { const xx = x + d; if (xx >= rx0 && xx <= rx1) m[y * w + xx] = 1; }
  }
  // 4-connected groups by flood fill (small region, small groups)
  const seen = new Uint8Array(w * h);
  const out: { b: [number, number, number, number]; d: number }[] = [];
  const stack: number[] = [];
  for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
    const i0 = y * w + x;
    if (!m[i0] || seen[i0]) continue;
    let x0 = x, x1 = x, y0 = y, y1 = y, n = 0;
    stack.push(i0); seen[i0] = 1;
    while (stack.length) {
      const i = stack.pop()!, px = i % w, py = (i / w) | 0;
      n++;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        const jx = j % w, jy = (j / w) | 0;
        if (jx < rx0 || jx > rx1 || jy < ry0 || jy > ry1 || seen[j] || !m[j]) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // one to four digits of body-type size
    if (bh < 5 * k || bh > 30 * k || bw > 70 * k || bw < 3 * k || n < 8 * k * k) continue;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const d = Math.hypot(Math.max(bx0 - cx, 0, cx - bx1), Math.max(by0 - cy, 0, cy - by1));
    out.push({ b: [x0, y0, x1 + 1, y1 + 1], d });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, max).map((o) => o.b);
}

/** Stretch the contrast: the darkest ink to black, the paper to white. A
 *  running head in pale small type (or at the curl of the page) reads as
 *  light grey, and the digit reader then guesses ("36" came back "16"). */
export function stretch(p: RGBA): RGBA {
  const n = p.width * p.height;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[p.data[i * 4]]++;
  const at = (q: number) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * n) return v; } return 255; };
  const lo = at(0.02), hi = at(0.6);
  if (hi - lo < 12) return p;
  const out = new Uint8ClampedArray(p.data.length);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(255, ((p.data[i * 4] - lo) * 255) / (hi - lo)));
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return { data: out, width: p.width, height: p.height };
}

/** Read each candidate with the digit reader and keep the most believable
 *  number. Line-end spots the main read already saw as digits are trusted
 *  most; a margin blob needs a confident read on its own. */
export async function bestNumber(cands: Candidate[], digits: Digits, roman: string | null = null): Promise<PageNo | null> {
  let best: { n: PageNo; score: number } | null = roman ? { n: roman, score: 90 } : null;
  for (const c of cands) {
    const hh = c.img.height;
    const f = Math.min(6, Math.max(1, 90 / hh));
    const big = f > 1.05 ? enlarge(c.img, f) : c.img;
    // as is and contrast-stretched: whichever the reader is surer of
    const reads = [await digits(big), await digits(stretch(big))]
      .map((r) => ({ text: r.text.replace(/\s+/g, ''), conf: r.conf }))
      .filter((r) => /^[1-9]\d{0,3}$/.test(r.text))
      .sort((x, y) => y.conf - x.conf);
    if (!reads.length) continue;
    const got = reads[0];
    // a tall thin mark beside the text (a page edge, a tab's side) reads as a
    // sure "1"; page 1 itself is seldom printed, so a blank is the better guess
    if (got.text === '1') continue;
    // "14" read again as "4" has lost a digit, not corrected one
    const seen = c.seen?.trim() ?? '';
    const lost = /^[1-9]\d{1,3}$/.test(seen) && got.text.length < seen.length && (seen.endsWith(got.text) || seen.startsWith(got.text));
    const text = lost ? seen : got.text;
    // a spot the main read also saw as digits is a number; only which one is
    // in doubt, and the digit reader is the better judge ("261" at 54 beat
    // the main read's "54")
    const floor = c.where === 'side' ? 75 : c.seen && /\d/.test(c.seen) ? 45 : 60;
    if (got.conf < floor) continue;
    // a margin blob read alone is less sure than a line end the main read saw
    const score = got.conf + (c.seen === text ? 30 : 0) - (c.where === 'side' ? 15 : 0);
    if (!best || score > best.score) best = { n: Number(text), score };
  }
  return best?.n ?? null;
}

/** The page number in a head or footer, judged from whole lines: a number at
 *  either end of a short line ("80 | BUILD", "RANDOMNESS AND OUR MIND 201")
 *  or alone. `col` is the text column's [left, right] and `body` its [top,
 *  bottom], in the same units as the lines. A number inside a sentence, in
 *  the facing page or on the desk behind the book does not qualify. */
export function headNumber(lines: Line[], col: [number, number], body: [number, number]): { n: number; conf: number; sure: boolean } | null {
  const W = Math.max(1e-6, col[1] - col[0]), H = Math.max(1e-6, body[1] - body[0]);
  let best: { n: number; conf: number; score: number; alone: boolean } | null = null;
  for (const l of lines) {
    const all = l.words ?? l.text.split(/\s+/).map((text) => ({ text, box: l.box, conf: l.conf }));
    const ws = all.filter((w) => /[\p{L}\p{N}]/u.test(w.text));      // not the "|" or "•" between them
    if (!ws.length) continue;
    for (const at of ws.length > 1 ? [0, ws.length - 1] : [0]) {
      const text = ws[at].text.replace(/^[|•·.,;:\-–—[(]+|[|•·.,;:\-–—\])]+$/g, '');
      if (!/^[1-9]\d{0,3}$/.test(text)) continue;
      const rest = ws.filter((_, i) => i !== at).map((w) => w.text).join(' ');
      const letters = rest.replace(/[^\p{L}]/gu, '');
      const caps = !!letters && letters === letters.toUpperCase();
      const wide = (l.box[2] - l.box[0]) / W;
      if (rest && !caps && (wide > 0.62 || /[.,;:?!”"]$/.test(rest))) continue;   // a line of the text itself
      const box = ws[at].box ?? l.box, x = (box[0] + box[2]) / 2, y = (box[1] + box[3]) / 2;
      const out = Math.max(col[0] - x, 0, x - col[1]) / W;
      if (out > 0.14) continue;
      const inside = Math.min(y - body[0], body[1] - y) / H;          // above 0: level with the text
      if (inside > 0.04) continue;
      const edge = Math.min(Math.abs(x - col[0]), Math.abs(x - col[1]), Math.abs(x - (col[0] + col[1]) / 2)) / W;
      const conf = Math.min(l.conf, ws[at].conf ?? 1);
      const score = conf + (caps ? 0.5 : rest ? 0.2 : 0.3) - edge - Math.max(0, -inside) * 1.5 - (Number(text) > 1500 ? 0.5 : 0);
      if (!best || score > best.score) best = { n: Number(text), conf, score, alone: !rest };
    }
  }
  // a stray mark beside the text reads as a lone digit; two digits seldom do
  if (!best || best.score <= 0.6 || best.conf < (best.alone && best.n < 10 ? 0.95 : 0.6)) return null;
  return { n: best.n, conf: best.conf, sure: best.conf >= 0.85 };
}

/** The text column a tab points into, found from the lines of a whole-photo
 *  read: lines that share its left and right ends. `tip` is where the tab
 *  points. Null when no line is near it. */
export function columnAt(lines: Line[], tip: [number, number]): { col: [number, number]; body: [number, number] } | null {
  const [tx, ty] = tip;
  const wideOnes = lines.filter((l) => l.conf > 0 && l.text.length > 20);
  const gap = (l: Line) => Math.max(l.box[0] - tx, 0, tx - l.box[2]) * 2 + Math.max(l.box[1] - ty, 0, ty - l.box[3]);
  const at = [...wideOnes].sort((a, b) => gap(a) - gap(b))[0];
  if (!at || gap(at) > 0.1) return null;
  const share = (l: Line) => (Math.min(l.box[2], at.box[2]) - Math.max(l.box[0], at.box[0])) / Math.min(l.box[2] - l.box[0], at.box[2] - at.box[0]);
  const same = wideOnes.filter((l) => share(l) > 0.6);
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
  const width = mid(same.map((l) => l.box[2] - l.box[0]));
  const text = same.filter((l) => l.box[2] - l.box[0] > 0.7 * width && l.text !== l.text.toUpperCase());
  if (text.length < 4) return null;
  return { col: [mid(text.map((l) => l.box[0])), mid(text.map((l) => l.box[2]))],
    body: [Math.min(...text.map((l) => l.box[1])), Math.max(...text.map((l) => l.box[3]))] };
}

/** Two strips of the page in one picture, a white band between them, so the
 *  head and the footer cost one read. */
export function stack(a: RGBA, b: RGBA): RGBA {
  const gap = 40, width = Math.max(a.width, b.width), height = a.height + gap + b.height;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [im, top] of [[a, 0], [b, a.height + gap]] as const) {
    for (let y = 0; y < im.height; y++) data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), (top + y) * width * 4);
  }
  return { data, width, height };
}
