// Flag detector: a TypeScript port of flagscan/phase0/detect.py (flags()).
//
// No colour list. A flag is a clearly coloured region (film over paper is far
// more saturated than paper, ink, skin or shadow) that reaches onto the page's
// text block. Tabs from other leaves stick out past the page and never cover
// text, so reaching the text block is the ownership test.
//
// All pixel tunables were set on photos scaled to 1100 px tall; `k` rescales
// them for other sizes (the live camera view runs smaller).

import {
  type Mask, close, convexHull, dilate, edt, erode, fillConvex, fillHoles, label, maxFilter, open, uniformFilter,
} from './morph';

export const VIEW_H = 1100;
const SAT_MIN = 0.40;
const VAL_MIN = 0.40;
const MIN_AREA = 250;
const REACH = 20;
const MAX_WIDTH = 75;
// type is darker than this share of the brightest paper around it; a soft
// (out-of-focus) photo gets a second, looser try (see detectFlags)
const INK_RATIO = 0.65, INK_RATIO_SOFT = 0.75;

export interface Pixels { data: Uint8ClampedArray | Uint8Array; width: number; height: number; channels?: 3 | 4 }

export interface Flag {
  tip: [number, number];        // fraction of width / height
  axis: [number, number];       // unit vector along the strip
  area: number;
  width: number;                // px across the strip, at this image's scale
  owned: boolean;
  hue: number;
  hex: string;
  bbox: [number, number, number, number];   // px
  shape: 'arrow' | 'rect';
  outside?: boolean;
}

export interface Detection {
  flags: Flag[];
  w: number;
  h: number;
  page: Mask;
  text: Mask;
  block: Mask;
  ink: Mask;
}

function hsv(px: Pixels) {
  const { width: w, height: h } = px;
  const c = px.channels ?? (px.data.length === w * h * 3 ? 3 : 4);
  const H = new Float32Array(w * h), S = new Float32Array(w * h), V = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = px.data[i * c] / 255, g = px.data[i * c + 1] / 255, b = px.data[i * c + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const d = Math.max(mx - mn, 1e-6);
    S[i] = mx > 0 ? (mx - mn) / Math.max(mx, 1e-6) : 0;
    V[i] = mx;
    let hh: number;
    if (mx === r) hh = (((g - b) / d) % 6 + 6) % 6;
    else if (mx === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    H[i] = hh * 60;
  }
  return { H, S, V, c };
}

/** Bounding box by loop: spreading a large region's pixel list into
 *  Math.min overflows the call stack (a wooden desk is one big region). */
function bounds(xs: number[], ys: number[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < x0) x0 = xs[i]; if (xs[i] > x1) x1 = xs[i];
    if (ys[i] < y0) y0 = ys[i]; if (ys[i] > y1) y1 = ys[i];
  }
  return [x0, y0, x1, y1];
}

const or = (a: Mask, b: Mask) => a.map((v, i) => v | b[i]) as Mask;
const and = (a: Mask, b: Mask) => a.map((v, i) => v & b[i]) as Mask;

function pageAndText(S: Float32Array, V: Float32Array, w: number, h: number, k: number, inkRatio: number) {
  const it = (n: number) => Math.max(1, Math.round(n * k));
  let paper: Mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) paper[i] = S[i] < 0.18 && V[i] > 0.55 ? 1 : 0;
  paper = open(paper, w, h, it(2));
  const { lab, n } = label(paper, w, h);
  const sizes = new Int32Array(n + 1);
  for (let i = 0; i < lab.length; i++) sizes[lab[i]]++;
  let page: Mask = new Uint8Array(w * h);
  for (let i = 0; i < lab.length; i++) if (lab[i] && sizes[lab[i]] > 0.04 * w * h) page[i] = 1;
  page = fillHoles(page, w, h);
  page = close(page, w, h, it(8));
  page = fillHoles(page, w, h);
  // film lying on the page is still page: otherwise a flag cuts a channel
  // through the text and splits the block in two exactly where it points
  const near = dilate(page, w, h, it(30));
  const film: Mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) film[i] = S[i] > 0.25 && V[i] > 0.55 && near[i] ? 1 : 0;
  page = fillHoles(or(page, film), w, h);
  // ink whatever its colour: "darker than its surroundings", not a fixed cut,
  // since type under pale film is lighter than type on bare paper
  const vmax = maxFilter(V, w, h, Math.max(3, Math.round(15 * k) | 1));
  const ink: Mask = new Uint8Array(w * h);
  const inkF = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (V[i] < inkRatio * vmax[i] && page[i]) { ink[i] = 1; inkF[i] = 1; }
  const dens = uniformFilter(inkF, w, h, Math.max(3, Math.round(21 * k) | 1));
  const inner = erode(page, w, h, it(6));
  let text: Mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) text[i] = dens[i] > 0.06 && inner[i] ? 1 : 0;
  text = close(text, w, h, it(6));
  return { page, text, ink };
}

/** Each page's text block as a solid convex outline, shrunk a little so a tab
 *  that only reaches the block's edge doesn't count. */
function textBlock(text: Mask, w: number, h: number, inset: number): Mask {
  const { lab, n } = label(text, w, h);
  const block: Mask = new Uint8Array(w * h);
  if (!n) return block;
  const sizes = new Int32Array(n + 1);
  for (let i = 0; i < lab.length; i++) sizes[lab[i]]++;
  // the hull only needs each component's leftmost and rightmost pixel per row
  const lo = new Map<number, Int32Array>(), hi = new Map<number, Int32Array>();
  for (let c = 1; c <= n; c++) {
    if (sizes[c] < 0.02 * w * h) continue;
    lo.set(c, new Int32Array(h).fill(-1));
    hi.set(c, new Int32Array(h).fill(-1));
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = lab[y * w + x];
      const L = lo.get(c);
      if (!L) continue;
      if (L[y] < 0) L[y] = x;
      hi.get(c)![y] = x;
    }
  }
  for (const [c, L] of lo) {
    const R = hi.get(c)!;
    const pts: [number, number][] = [];
    for (let y = 0; y < h; y++) if (L[y] >= 0) { pts.push([L[y], y]); pts.push([R[y], y]); }
    fillConvex(block, w, h, convexHull(pts));
  }
  return erode(block, w, h, inset);
}

function shapeOf(xs: number[], ys: number[]) {
  const n = xs.length;
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) { cx += xs[i]; cy += ys[i]; }
  cx /= n; cy /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - cx, dy = ys[i] - cy;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  sxx /= n - 1; syy /= n - 1; sxy /= n - 1;
  // eigen-decomposition of the 2x2 covariance
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(tr * tr / 4 - det, 0));
  const l1 = tr / 2 + disc, l0 = tr / 2 - disc;
  let ax = sxy, ay = l1 - sxx;
  if (Math.abs(ax) + Math.abs(ay) < 1e-9) { ax = sxx >= syy ? 1 : 0; ay = sxx >= syy ? 0 : 1; }
  const norm = Math.hypot(ax, ay);
  ax /= norm; ay /= norm;
  const proj = new Float64Array(n);
  for (let i = 0; i < n; i++) proj[i] = (xs[i] - cx) * ax + (ys[i] - cy) * ay;
  const sorted = Float64Array.from(proj).sort();
  const q = (p: number) => {             // numpy's default linear quantile
    const pos = p * (n - 1), a = Math.floor(pos), b = Math.min(a + 1, n - 1);
    return sorted[a] + (sorted[b] - sorted[a]) * (pos - a);
  };
  const lo = q(0.02), hi = q(0.98);
  const end = (test: (v: number) => boolean) => {
    let sx = 0, sy = 0, c = 0;
    for (let i = 0; i < n; i++) if (test(proj[i])) { sx += xs[i]; sy += ys[i]; c++; }
    return [sx / c, sy / c] as [number, number];
  };
  const ends = [end((v) => v <= lo), end((v) => v >= hi)];
  // width near each end: arrow tips narrow, rectangular tabs don't
  const span = hi - lo;
  const widthNear = (atLow: boolean) => {
    const cut = atLow ? lo + 0.2 * span : hi - 0.2 * span;
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < n; i++) {
      if (atLow ? proj[i] <= cut : proj[i] >= cut) {
        const across = -(xs[i] - cx) * ay + (ys[i] - cy) * ax;
        mn = Math.min(mn, across); mx = Math.max(mx, across);
      }
    }
    return mx - mn;
  };
  const minor = 4 * Math.sqrt(Math.max(l0, 0));
  return { axis: [ax, ay] as [number, number], ends, minor, widths: [widthNear(true), widthNear(false)] };
}

export function detectFlags(px: Pixels): Detection {
  const { width: w, height: h } = px;
  const k = h / VIEW_H;
  const it = (n: number) => Math.max(1, Math.round(n * k));
  const { H, S, V, c } = hsv(px);
  let { page, text, ink } = pageAndText(S, V, w, h, k, INK_RATIO);
  let colour: Mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) colour[i] = S[i] > SAT_MIN && V[i] > VAL_MIN ? 1 : 0;
  colour = close(colour, w, h, Math.max(1, Math.round(2 * k)), true);   // 5x5: bridge type under film
  colour = open(colour, w, h, 1);
  let block = textBlock(text, w, h, it(6));
  // An out-of-focus phone photo blurs type to ~20% darker than the paper, and
  // no text block is found at all. Only then try a looser ink cut: using it
  // everywhere shifts the blocks on sharp photos and hurt a curved spread.
  if (!block.some((v) => v)) {
    ({ page, text, ink } = pageAndText(S, V, w, h, k, INK_RATIO_SOFT));
    block = textBlock(text, w, h, it(6));
  }
  const minArea = MIN_AREA * k * k, maxWidth = MAX_WIDTH * k;
  const collect = (m: Mask, block: Mask) => {
    const { lab, n } = label(m, w, h);
    const groups: { xs: number[]; ys: number[]; onBlock: boolean }[] = [];
    for (let i = 0; i <= n; i++) groups.push({ xs: [], ys: [], onBlock: false });
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const l = lab[y * w + x];
        if (!l) continue;
        const g = groups[l];
        g.xs.push(x); g.ys.push(y);
        if (block[y * w + x]) g.onBlock = true;
      }
    }
    return groups.slice(1);
  };
  const find = (block: Mask, wholeColour = false) => {
    const depth = edt(block, w, h);
    const reach = dilate(block, w, h, it(REACH));
    const flags: Flag[] = [];
    for (const g of collect(wholeColour ? colour : and(colour, reach), block)) {
      const area = g.xs.length;
      if (area < minArea || !g.onBlock) continue;
      const { axis, ends, minor, widths } = shapeOf(g.xs, g.ys);
      const dAt = (e: [number, number]) => depth[Math.trunc(e[1]) * w + Math.trunc(e[0])];
      const ti = dAt(ends[1]) > dAt(ends[0]) ? 1 : 0;
      const tip = ends[ti];
      const thin = minor <= maxWidth;
      let r = 0, gg = 0, b = 0;
      const hues: number[] = [];
      for (let i = 0; i < area; i++) {
        const p = g.ys[i] * w + g.xs[i];
        r += px.data[p * c]; gg += px.data[p * c + 1]; b += px.data[p * c + 2];
        hues.push(H[p]);
      }
      hues.sort((a, bb) => a - bb);
      const hue = area % 2 ? hues[(area - 1) / 2] : (hues[area / 2 - 1] + hues[area / 2]) / 2;
      const hex = '#' + [r, gg, b].map((v) => Math.trunc(v / area).toString(16).padStart(2, '0')).join('');
      flags.push({
        tip: [tip[0] / w, tip[1] / h],
        axis, area, width: Math.round(minor),
        owned: thin && dAt(tip) > 0,
        hue: Math.round(hue), hex,
        bbox: bounds(g.xs, g.ys),
        shape: widths[ti] < 0.6 * widths[1 - ti] ? 'arrow' : 'rect',
      });
    }
    return { flags, reach };
  };
  let { flags, reach } = find(block);
  // Type on one side of a tilted spread can be out of focus while the rest is
  // sharp: the block then stops short of the real margin and a flag lying on
  // the soft lines misses it. Only when nothing was owned, try the looser ink
  // cut and grow the text by the density window it loses at the line ends,
  // and keep that try only if it owns a flag (2026-12-14 phone photo).
  if (!flags.some((f) => f.owned)) {
    const soft = pageAndText(S, V, w, h, k, INK_RATIO_SOFT);
    const softBlock = textBlock(dilate(soft.text, w, h, it(10)), w, h, it(6));
    const second = find(softBlock);
    if (second.flags.some((f) => f.owned)) {
      ({ page, text, ink } = soft);
      block = softBlock;
      ({ flags, reach } = second);
    }
  }
  // When a flag is cut off by the reach mask, measure its complete shape.
  if (!flags.some((f) => f.owned)) {
    const whole = find(block, true);
    if (whole.flags.some((f) => f.owned)) ({ flags, reach } = whole);
  }
  // coloured things that never reached the text: kept for overlays only
  const notReach = reach.map((v) => (v ? 0 : 1)) as Mask;
  for (const g of collect(and(colour, notReach), block)) {
    if (g.xs.length < minArea) continue;
    flags.push({
      tip: [0, 0], axis: [1, 0], area: g.xs.length, width: 0, owned: false, hue: 0, hex: '#000000',
      bbox: bounds(g.xs, g.ys),
      shape: 'rect', outside: true,
    });
  }
  return { flags, w, h, page, text, block, ink };
}

/** A plain colour word for a measured flag colour (recorded, never filtered on). */
export function colourName(hue: number, hex: string): string {
  const v = parseInt(hex.slice(1), 16);
  const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const light = mx > 200 && (mx - mn) / mx < 0.45;
  if (hue < 15 || hue >= 330) return light ? 'pink' : 'red';
  if (hue < 40) return 'orange';
  if (hue < 70) return 'yellow';
  if (hue < 160) return 'green';
  if (hue < 200) return 'teal';
  if (hue < 255) return 'blue';
  if (hue < 290) return 'purple';
  return 'pink';
}
