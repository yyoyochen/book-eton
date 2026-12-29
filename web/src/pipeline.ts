// One frozen page → flags, text lines, and a proposed passage per flag.
// Pure: the OCR engine is passed in, so the same code runs in the app and in
// the Node evaluation against the owner's test photos.

import type { RecordStage } from './scan-metrics';
import { colourName, detectFlags, type Detection, type Flag, type Pixels, VIEW_H } from './vision/flags';
import { crop, flatten, maxChannel, resizeTo, rotate, type RGBA } from './vision/image';
import { straighten, textTilt } from './vision/deskew';
import { label } from './vision/morph';
import { type Line, type Proposal, propose } from './passage';
import { bestNumber, columnAt, headNumber, lineCandidates, marginBlobs, rereadRoman, romanPage, romanSpot, stack, type Candidate, type Digits, type PageNo } from './pagenum';

export type Ocr = (img: RGBA) => Promise<Line[]>;

export interface Target {
  flag: Flag;
  colour: { hex: string; name: string };
  lineIdx: number | null;
  proposal: Proposal | null;
  page: PageNo | null;       // the page this flag's block is on (a spread has two)
}

export interface PageResult {
  upright: RGBA;           // the photo turned so lines run left to right, OCR size
  view: RGBA;              // the same at VIEW_H, what the flags were found on
  quarter: 0 | 1 | 3;
  lines: Line[];
  targets: Target[];
  page: PageNo | null;
  pages: (PageNo | null)[];  // per text block read
  ocrConf: number;
}

/** Longest side the OCR sees: enough for body type, quick enough on a phone. */
export const OCR_MAX = 2400;

/** The OCR line under a flag's tip: the tip sits inside the line's band across
 *  the reading direction (with a quarter-line of slack) and near its extent. */
export function targetLine(flag: Flag, lines: Line[], viewW: number, viewH: number): number | null {
  const tx = flag.tip[0] * viewW, ty = flag.tip[1] * viewH;
  const slack = 40 * (viewH / VIEW_H);
  let best: [number, number] | null = null;
  lines.forEach((ln, i) => {
    const [x0, y0, x1, y1] = [ln.box[0] * viewW, ln.box[1] * viewH, ln.box[2] * viewW, ln.box[3] * viewH];
    const pad = 0.25 * (y1 - y0);
    if (ty < y0 - pad || ty > y1 + pad) return;
    if (tx < x0 - slack || tx > x1 + slack) return;
    const d = Math.abs(ty - (y0 + y1) / 2);
    if (!best || d < best[0]) best = [d, i];
  });
  return best ? best[1] : null;
}

/** A printed page number: 1-4 digits alone, or at either end of a running
 *  head ("14 SOLON'S WARNING", "RANDOMNESS AND OUR MIND 201"), on a line at
 *  the top or bottom of what was read. */
export function pageNumber(lines: Line[]): number | null {
  if (!lines.length) return null;
  const top = Math.min(...lines.map((l) => l.box[1])), bot = Math.max(...lines.map((l) => l.box[3]));
  const H = bot - top || 1;
  const cands: [number, number][] = [];
  for (const l of lines) {
    const edge = Math.min(l.box[1] - top, bot - l.box[3]) / H;
    if (edge > 0.06 || l.conf < 0.5) continue;      // a garbled line's digits mean nothing
    const t = l.text.trim().split(/\s+/);
    const rest = t.length > 1 ? t.slice(1).join(' ') : '';
    const head = (s: string) => !s || s === s.toUpperCase() || s.length < 40;
    let n: string | undefined;
    if (/^\d{1,4}$/.test(t[0]) && head(rest)) n = t[0];
    else if (/^\d{1,4}$/.test(t[t.length - 1]) && head(t.slice(0, -1).join(' '))) n = t[t.length - 1];
    if (n) cands.push([edge, Number(n)]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  return cands.length ? cands[0][1] : null;
}

/** Keep phone photos portrait; OCR chooses between the two rotations if needed. */
export function portraitTurns(width: number, height: number): (0 | 1 | 3)[] {
  return width > height ? [1, 3] : [0];
}
/** Below this an upright read is nonsense, not merely blurry (measured on the
 *  test photos: right way up .79 and more, sideways .29 and less). */
export const SIDEWAYS_CONF = 0.5;
/** A turned read must beat the upright one by this much before the photo turns. */
const TURN_GAIN = 0.25;
const meanConf = (lines: Line[]) => {
  const n = lines.reduce((s, l) => s + l.text.length, 0);
  return n ? lines.reduce((s, l) => s + l.conf * l.text.length, 0) / n : 0;
};

/** Columns where a dark line runs down most of the block: the spine between
 *  two open pages. Found as the longest dark path that moves at most one
 *  pixel sideways per row, so a tilted or bowed gutter still counts; type
 *  never makes a long one because the gaps between lines are paper. */
export function gutters(view: RGBA, x0: number, y0: number, x1: number, y1: number): number[] {
  return gutterPaths(view, x0, y0, x1, y1).map((p) => p.x);
}

export interface GutterPath { x: number; top: number; at: Int32Array }   // `at[i]` = the line's x on row top + i

/** The same lines row by row: a photographed spine slants and bows, so one
 *  straight cut through it slices letters off the lines beside it. */
export function gutterPaths(view: RGBA, x0: number, y0: number, x1: number, y1: number): GutterPath[] {
  const w = view.width, W = x1 - x0 + 1, R = y1 - y0 + 1;
  if (W < 1 || R < 1) return [];
  const dark = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return Math.max(view.data[i], view.data[i + 1], view.data[i + 2]) < 115;
  };
  const run = new Uint16Array(W * R);            // longest dark path ending here
  const best = new Int32Array(W), bestRow = new Int32Array(W);
  for (let r = 0; r < R; r++) for (let c = 0; c < W; c++) {
    if (!dark(x0 + c, y0 + r)) continue;
    const up = (r - 1) * W + c;
    const v = r ? 1 + Math.max(run[up], c ? run[up - 1] : 0, c < W - 1 ? run[up + 1] : 0) : 1;
    run[r * W + c] = v;
    if (v > best[c]) { best[c] = v; bestRow[c] = r; }
  }
  const need = 0.35 * (y1 - y0);
  const ends: number[] = [];
  for (let c = 0; c < W; c++) {
    if (best[c] < need) continue;
    const last = ends.length - 1;
    if (ends.length && c - ends[last] <= 3) { if (best[c] > best[ends[last]]) ends[last] = c; }
    else ends.push(c);
  }
  return ends.map((end) => {
    const n = best[end], at = new Int32Array(n);
    let c = end;
    for (let i = n - 1, r = bestRow[end]; i >= 0; i--, r--) {
      at[i] = x0 + c;
      if (!i) break;
      const want = run[r * W + c] - 1, up = (r - 1) * W;
      if (run[up + c] !== want) c += c && run[up + c - 1] === want ? -1 : 1;
    }
    return { x: x0 + end, top: y0 + bestRow[end] - n + 1, at };
  });
}

/** The text block each owned flag reaches into, as crop rectangles in view
 *  pixels (grown to take in the header/footer lines), with the block mask. */
export function blockCrops(det: Detection, view: RGBA) {
  const { w, h } = det;
  const k = h / VIEW_H;
  const { lab } = label(det.block, w, h);
  const ids = new Set<number>();
  for (const f of det.flags) {
    if (!f.owned) continue;
    const id = lab[Math.trunc(f.tip[1] * h) * w + Math.trunc(f.tip[0] * w)];
    if (id) ids.add(id);
  }
  // no flag found: read the biggest block anyway, so the owner can tap the
  // line a missed flag points at
  if (!ids.size) {
    const sizes = new Map<number, number>();
    for (const v of lab) if (v) sizes.set(v, (sizes.get(v) ?? 0) + 1);
    let top = 0, most = 0;
    for (const [id, n] of sizes) if (n > most) { top = id; most = n; }
    if (top) ids.add(top);
  }
  return [...ids].map((id) => {
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < lab.length; i++) if (lab[i] === id) {
      const x = i % w, y = (i / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // Two open pages' text can touch at the spine and form one block. Keep
    // only the column of text the flags sit in: walk out from the flags' x
    // until the text runs out (the gutter) for longer than a word gap.
    const prof = new Float32Array(w);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (det.text[y * w + x] && lab[y * w + x] === id) prof[x]++;
    const peak = Math.max(...prof);
    const tips = det.flags.filter((f) => f.owned && lab[Math.trunc(f.tip[1] * h) * w + Math.trunc(f.tip[0] * w)] === id).map((f) => f.tip[0] * w);
    const gap = Math.round(10 * k);
    const walk = (from: number, step: number, stop: number) => {
      let x = from, last = from, miss = 0;
      while (x !== stop) {
        x += step;
        if (prof[x] > 0.2 * peak) { last = x; miss = 0; } else if (++miss > gap) break;
      }
      return last;
    };
    // the spine beside this column on every row, if one was found
    const left = new Float32Array(h).fill(-1), right = new Float32Array(h).fill(w);
    let leftSpine = false, rightSpine = false;
    if (tips.length) {
      x0 = walk(Math.trunc(Math.min(...tips)), -1, x0);
      x1 = walk(Math.trunc(Math.max(...tips)), 1, x1);
      // a curved spread hides the gutter from the text profile; the spine
      // shows instead as a long dark line running down the page
      const lo = Math.min(...tips), hi = Math.max(...tips);
      for (const { x: g, top, at } of gutterPaths(view, x0, y0, x1, y1)) {
        const rowX = (y: number) => at[Math.min(at.length - 1, Math.max(0, y - top))];
        if (g < lo) {
          x0 = Math.max(x0, g + gap); leftSpine = true;
          for (let y = 0; y < h; y++) left[y] = Math.max(left[y], rowX(y));
        }
        if (g > hi) {
          x1 = Math.min(x1, g - gap); rightSpine = true;
          for (let y = 0; y < h; y++) right[y] = Math.min(right[y], rowX(y));
        }
      }
    }
    const mx = 16 * k, my = 0.06 * h;
    // Read everything between the spine (or the column's edge) and the outer
    // margin: a shadowed or bowed corner is missing from the block, and
    // whitening it there cut words off the lines. The facing page goes white,
    // except the strips above and below where page numbers sit.
    const clear = 2 * k;
    const from = leftSpine ? Math.max(0, Math.min(...left.subarray(y0, y1 + 1)) + clear) : Math.max(0, x0 - mx);
    const to = rightSpine ? Math.min(w, Math.max(...right.subarray(y0, y1 + 1)) - clear) : Math.min(w, x1 + mx);
    const own = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const a = Math.max(from, left[y] + clear), b = Math.min(to, right[y] - clear);
      for (let x = Math.ceil(a); x < b; x++) own[y * w + x] = 1;
    }
    return { leftSpine, rightSpine, x0: from, y0: Math.max(0, y0 - my), x1: to, y1: Math.min(h, y1 + my), bx0: x0, bx1: x1, by0: y0, by1: y1, own };
  });
}

type Crop = ReturnType<typeof blockCrops>[number];
interface ReadBlock { c: Crop; flat: RGBA; got: Line[] }

async function readBlocks(upright: RGBA, view: RGBA, det: Detection, ocr: Ocr) {
  const sx = upright.width / det.w, sy = upright.height / det.h;
  const lines: Line[] = [];
  const blocks: ReadBlock[] = [];
  for (const c of blockCrops(det, view)) {
    const X0 = c.x0 * sx, Y0 = c.y0 * sy;
    const part = crop(upright, X0, Y0, c.x1 * sx, c.y1 * sy);
    const keep = (x: number, y: number) => {
      const vx = Math.min(det.w - 1, Math.trunc((x + X0) / sx)), vy = Math.min(det.h - 1, Math.trunc((y + Y0) / sy));
      return c.own[vy * det.w + vx] === 1 || vy < c.by0 || vy > c.by1;
    };
    const flat = flatten(maxChannel(part), keep);
    const got = await ocr(flat);
    blocks.push({ c, flat, got });
    const fx = (v: number) => (X0 + v * part.width) / upright.width, fy = (v: number) => (Y0 + v * part.height) / upright.height;
    for (const l of got) {
      lines.push({
        ...l,
        block: blocks.length - 1,
        box: [fx(l.box[0]), fy(l.box[1]), fx(l.box[2]), fy(l.box[3])],
        first: l.first ? [fx(l.first[0]), fy(l.first[1])] : undefined,
        words: l.words?.map((wd) => ({ ...wd, box: [fx(wd.box[0]), fy(wd.box[1]), fx(wd.box[2]), fy(wd.box[3])] as [number, number, number, number] })),
      });
    }
  }
  return { lines, blocks };
}

/** The head and footer of a block's page, read on their own and generously: the
 *  main read is cut close to the text, which loses a number that stands apart
 *  (above a chapter heading, out by the margin). Lines come back in view px. */
async function headAndFoot(upright: RGBA, det: Detection, c: Crop, body: [number, number], ocr: Ocr): Promise<{ lines: Line[]; cands: Candidate[] }> {
  const sx = upright.width / det.w, sy = upright.height / det.h;
  const wide = c.bx1 - c.bx0;
  const x0 = Math.max(0, c.leftSpine ? c.x0 : c.bx0 - 0.1 * wide), x1 = Math.min(det.w, c.rightSpine ? c.x1 : c.bx1 + 0.1 * wide);
  const cut = (y0: number, y1: number) => { y0 = Math.max(0, y0); y1 = Math.min(det.h, y1); return { y0, img: flatten(maxChannel(crop(upright, x0 * sx, y0 * sy, x1 * sx, y1 * sy)), () => true) }; };
  const head = cut(body[0] - 0.17 * det.h, body[0] + 0.05 * det.h), foot = cut(body[1] - 0.04 * det.h, body[1] + 0.12 * det.h);
  const sheet = stack(head.img, foot.img);
  const y = (f: number) => {
    const p = f * sheet.height, low = p >= head.img.height + 20;
    return low ? foot.y0 + (p - head.img.height - 40) / sy : head.y0 + p / sy;
  };
  const box = (b: [number, number, number, number]) => [x0 + b[0] * sheet.width / sx, y(b[1]), x0 + b[2] * sheet.width / sx, y(b[3])] as [number, number, number, number];
  const read = await ocr(sheet);
  // Short lines outside the text: their ends are read again for digits ("45" came back "4s").
  const apart = read.filter((l) => { const b = box(l.box), m = (b[1] + b[3]) / 2; return (m < body[0] || m > body[1]) && b[2] - b[0] < 0.85 * wide; });
  return { lines: read.map((l) => ({ ...l, box: box(l.box), words: l.words?.map((w) => ({ ...w, box: box(w.box) })) })), cands: lineCandidates(sheet, apart) };
}

/** The page number of the text a tab points into, from a read of the whole photo. */
function pageAt(all: Line[], tip: [number, number]): number | null {
  const at = columnAt(all, tip), found = at && headNumber(all, at.col, at.body);
  return found?.sure ? found.n : null;
}

/** Dark brown: a wooden table showing beside the page, not a tab (they are bright, even in shadow). */
export function woody(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r > g && g > b && r < 150 && g / r > 0.55 && g / r < 0.85;
}

/** Each block's printed page: line ends of the head and footer re-read for
 *  digits, small ink groups in the margins (a number halfway down the outer
 *  or inner edge), and lowercase roman numerals; the main read's own guess
 *  last. Without a digit reader, only the main read's guess. */
async function blockPages(upright: RGBA, det: Detection, blocks: ReadBlock[], ocr: Ocr, digits: Digits | undefined, all: Line[]): Promise<(PageNo | null)[]> {
  const sx = upright.width / det.w, sy = upright.height / det.h;
  const k = det.h / VIEW_H;
  const out: (PageNo | null)[] = [];
  for (const { c, flat, got } of blocks) {
    if (!digits) { out.push(pageNumber(got) ?? romanPage(got)); continue; }
    const col: [number, number] = [c.bx0, c.bx1], body: [number, number] = [c.by0, c.by1];
    const tips = det.flags.filter((f) => f.owned && f.tip[0] * det.w >= c.bx0 - 20 * k && f.tip[0] * det.w <= c.bx1 + 20 * k
      && f.tip[1] * det.h >= c.by0 && f.tip[1] * det.h <= c.by1).map((f) => f.tip);
    let plain: number | null = null;
    for (const tip of tips.length ? tips : [[(c.bx0 + c.bx1) / 2 / det.w, (c.by0 + c.by1) / 2 / det.h] as [number, number]]) plain ??= pageAt(all, tip);
    if (plain !== null) { out.push(plain); continue; }
    const strips = await headAndFoot(upright, det, c, body, ocr);
    const found = headNumber(strips.lines, col, body);
    if (found?.sure) { out.push(found.n); continue; }
    const rs = romanSpot(got);
    const roman = rs ? await rereadRoman(flat, rs, digits) : null;
    const cands: Candidate[] = [...strips.cands, ...lineCandidates(flat, got)];
    for (const [x0, y0, x1, y1] of marginBlobs(det.ink, det.page, c.own, det.w, det.h, [c.bx0, c.by0, c.bx1, c.by1], k)) {
      const pad = 0.5 * (y1 - y0);
      const region = crop(upright, (x0 - pad) * sx, (y0 - pad) * sy, (x1 + pad) * sx, (y1 + pad) * sy);
      cands.push({ img: flatten(maxChannel(region)), where: 'side' });
    }
    out.push((await bestNumber(cands, digits, roman)) ?? found?.n ?? pageNumber(got));
  }
  return out;
}

export async function processPage(photo: Pixels, ocr: Ocr, onStep?: (s: string) => void, digits?: Digits, options: { wholeRead?: Ocr; maxDimension?: number; recordStage?: RecordStage; onOrientation?: () => void; manualOrientation?: boolean } = {}): Promise<PageResult> {
  const record = options.recordStage;
  let started = performance.now();
  onStep?.('flags');
  const first = detectFlags(resizeTo(photo, VIEW_H));
  // A flag can be angled or falsely detected. Use the captured image's shape
  // to keep the review portrait, and OCR confidence to choose the direction.
  const turns: (0 | 1 | 3)[] = options.manualOrientation ? [0] : portraitTurns(photo.width, photo.height);
  record?.('flags', performance.now() - started);
  started = performance.now();
  const big = resizeTo(photo, Math.round(photo.height * Math.min(1, (options.maxDimension ?? OCR_MAX) / Math.max(photo.width, photo.height))));
  record?.('prepare', performance.now() - started);
  let best: { quarter: 0 | 1 | 3; upright: RGBA; view: RGBA; det: Detection; lines: Line[]; blocks: ReadBlock[]; conf: number } | null = null;
  for (let n = 0; n < turns.length; n++) {
    const q = turns[n];
    const attemptStarted = performance.now();
    options.onOrientation?.();
    let upright = q ? rotate(big, q) : big;
    let view = resizeTo(upright, VIEW_H);
    let det = q ? detectFlags(view) : first;
    const tilt = options.manualOrientation ? 0 : textTilt(det.ink, det.w, det.h);
    if (tilt) {
      upright = straighten(upright, tilt);
      view = resizeTo(upright, VIEW_H);
      det = detectFlags(view);
    }
    onStep?.('ocr');
    const ocrStarted = performance.now();
    const { lines, blocks } = await readBlocks(upright, view, det, ocr);
    record?.('ocr', performance.now() - ocrStarted);
    if (n > 0) record?.('orientationRetry', performance.now() - attemptStarted);
    const conf = meanConf(lines);
    const needed = !best ? -1 : best.quarter === 0 ? best.conf + TURN_GAIN : best.conf;
    if (conf > needed) best = { quarter: q, upright, view, det, lines, blocks, conf };
    if (conf > 0.75) break;       // clearly the right way up; skip the other try
    // A portrait photo of a book lying sideways reads as nonsense: only then
    // try both turns, so an upright photo is never turned by a weak read.
    if (q === 0 && !options.manualOrientation && conf < SIDEWAYS_CONF) turns.push(1, 3);
  }
  const { quarter, upright, view, det, lines, blocks, conf } = best!;
  onStep?.('page');
  started = performance.now();
  // The whole untouched photo, when a quick reader is there to read it (the Mac): no cut can lose the number.
  const whole = options.wholeRead ? await options.wholeRead(upright) : [];
  const pages = await blockPages(upright, det, blocks, ocr, digits, whole);
  record?.('pageNumber', performance.now() - started);
  const anyPage = pages.find((p) => p !== null) ?? null;
  const owned = det.flags.filter((f) => f.owned), real = owned.filter((f) => !woody(f.hex));
  const targets: Target[] = (real.length ? real : owned).map((flag) => {
    const lineIdx = targetLine(flag, lines, view.width, view.height);
    const blk = lineIdx === null ? undefined : lines[lineIdx].block;
    return {
      flag,
      colour: { hex: flag.hex, name: colourName(flag.hue, flag.hex) },
      lineIdx,
      proposal: lineIdx === null ? null : propose(lines, lineIdx),
      page: pageAt(whole, flag.tip as [number, number]) ?? (blk !== undefined ? pages[blk] : null) ?? anyPage,
    };
  });
  // top to bottom, as you'd read them
  targets.sort((a, b) => a.flag.tip[1] - b.flag.tip[1]);
  return { upright, view, quarter, lines, targets, page: targets[0]?.page ?? anyPage, pages, ocrConf: conf };
}

/** Tesseract's block tree → our lines, boxes as fractions of the image. */
export function linesFromTesseract(blocks: any[] | null | undefined, w: number, h: number): Line[] {
  const out: Line[] = [];
  for (const b of blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) {
    // a lone upright bar is the edge of the page or a tab, never a word
    const words = (l.words ?? []).filter((wd: any) => /[^\s|¦]/.test(wd.text));
    if (!words.length) continue;
    const f = words[0].bbox;
    out.push({
      text: words.map((wd: any) => wd.text).join(' '),
      conf: l.confidence / 100,
      box: [l.bbox.x0 / w, l.bbox.y0 / h, l.bbox.x1 / w, l.bbox.y1 / h],
      first: [(f.x0 + f.x1) / 2 / w, (f.y0 + f.y1) / 2 / h],
      words: words.map((wd: any) => ({
        text: wd.text, conf: wd.confidence / 100,
        box: [wd.bbox.x0 / w, wd.bbox.y0 / h, wd.bbox.x1 / w, wd.bbox.y1 / h] as [number, number, number, number],
      })),
    });
  }
  return out;
}

/** The Mac's Vision reader → our lines. Vision reads upside-down and sideways
 *  text just as well as upright, so a line whose first word sits at its right
 *  end, or that stands taller than wide, is what a wrong turn of the page
 *  produces: its confidence goes to 0, so the turn that reads upright wins. */
export function linesFromVision(raw: any[] | null | undefined): Line[] {
  const out: Line[] = [];
  for (const l of raw ?? []) {
    if (!l?.text?.trim() || !Array.isArray(l.box)) continue;
    const [x0, y0, x1, y1] = l.box as number[];
    const w = x1 - x0, h = y1 - y0;
    const first = Array.isArray(l.first) ? (l.first as [number, number]) : undefined;
    const sideways = l.text.length >= 4 && h > w;
    const flipped = !!first && l.text.length >= 4 && first[0] > x0 + w / 2;
    out.push({
      text: l.text,
      conf: sideways || flipped ? 0 : l.conf,
      box: [x0, y0, x1, y1],
      first,
      words: (l.words ?? []).map((wd: any) => ({ text: wd.text, conf: wd.conf, box: wd.box })),
    });
  }
  return out;
}
