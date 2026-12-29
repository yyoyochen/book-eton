// Binary-image tools: the small subset of scipy.ndimage the flag detector
// needs, written for speed on a phone. Masks are Uint8Array of 0/1, row-major.
// Every "iterations=n" morphology with scipy's default cross structure is a
// city-block (L1) distance threshold, so each is O(pixels) whatever n is.

export type Mask = Uint8Array;

const BIG = 1 << 28;

/** L1 distance from every pixel to the nearest pixel where `src` == 1. */
function cityDist(src: Mask, w: number, h: number): Int32Array {
  const d = new Int32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = src[i] ? 0 : BIG;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0 && d[i - 1] + 1 < d[i]) d[i] = d[i - 1] + 1;
      if (y > 0 && d[i - w] + 1 < d[i]) d[i] = d[i - w] + 1;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1 && d[i + 1] + 1 < d[i]) d[i] = d[i + 1] + 1;
      if (y < h - 1 && d[i + w] + 1 < d[i]) d[i] = d[i + w] + 1;
    }
  }
  return d;
}

/** Chessboard (L-inf) distance to the nearest 1: square-structure morphology. */
function chessDist(src: Mask, w: number, h: number): Int32Array {
  const d = new Int32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = src[i] ? 0 : BIG;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let m = d[i];
      if (x > 0) m = Math.min(m, d[i - 1] + 1);
      if (y > 0) {
        m = Math.min(m, d[i - w] + 1);
        if (x > 0) m = Math.min(m, d[i - w - 1] + 1);
        if (x < w - 1) m = Math.min(m, d[i - w + 1] + 1);
      }
      d[i] = m;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let m = d[i];
      if (x < w - 1) m = Math.min(m, d[i + 1] + 1);
      if (y < h - 1) {
        m = Math.min(m, d[i + w] + 1);
        if (x < w - 1) m = Math.min(m, d[i + w + 1] + 1);
        if (x > 0) m = Math.min(m, d[i + w - 1] + 1);
      }
      d[i] = m;
    }
  }
  return d;
}

const not = (m: Mask): Mask => m.map((v) => (v ? 0 : 1));

export function dilate(m: Mask, w: number, h: number, n: number, square = false): Mask {
  if (n <= 0) return m.slice();
  const d = (square ? chessDist : cityDist)(m, w, h);
  return d.map((v) => (v <= n ? 1 : 0)) as unknown as Mask;
}

/** Erosion with scipy's border_value=0: pixels within n of the frame edge go too. */
export function erode(m: Mask, w: number, h: number, n: number, square = false): Mask {
  if (n <= 0) return m.slice();
  const d = (square ? chessDist : cityDist)(not(m), w, h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ey = Math.min(y + 1, h - y);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      const edge = square ? Math.min(x + 1, w - x, ey) : Math.min(x + 1, w - x, ey);
      if (Math.min(d[i], edge) > n) out[i] = 1;
    }
  }
  return out;
}

export const open = (m: Mask, w: number, h: number, n: number, sq = false) => dilate(erode(m, w, h, n, sq), w, h, n, sq);
export const close = (m: Mask, w: number, h: number, n: number, sq = false) => erode(dilate(m, w, h, n, sq), w, h, n, sq);

/** Fill enclosed background (4-connected to nothing on the frame edge). */
export function fillHoles(m: Mask, w: number, h: number): Mask {
  const out = new Uint8Array(w * h).fill(1);
  const stack: number[] = [];
  const push = (i: number) => { if (!m[i] && out[i]) { out[i] = 0; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < (h - 1) * w) push(i + w);
  }
  return out;
}

/** 4-connected components. Labels start at 1; 0 is background. */
export function label(m: Mask, w: number, h: number): { lab: Int32Array; n: number } {
  const lab = new Int32Array(w * h);
  let n = 0;
  const stack: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    n++;
    lab[s] = n;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of nb) {
        if (j >= 0 && j < m.length && m[j] && !lab[j]) { lab[j] = n; stack.push(j); }
      }
    }
  }
  return { lab, n };
}

const reflect = (i: number, n: number) => {
  // scipy 'reflect' mode: (d c b a | a b c d | d c b a)
  while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1;
  return i;
};

/** Sliding max over a size x size window (reflect edges = clamped window). */
export function maxFilter(v: Float32Array, w: number, h: number, size: number): Float32Array {
  const r = size >> 1;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let m = -Infinity;
      const a = Math.max(0, x - r), b = Math.min(w - 1, x + (size - 1 - r));
      for (let k = a; k <= b; k++) if (v[row + k] > m) m = v[row + k];
      tmp[row + x] = m;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let m = -Infinity;
      const a = Math.max(0, y - r), b = Math.min(h - 1, y + (size - 1 - r));
      for (let k = a; k <= b; k++) if (tmp[k * w + x] > m) m = tmp[k * w + x];
      out[y * w + x] = m;
    }
  }
  return out;
}

/** Box mean over a size x size window, scipy 'reflect' edges, via running sums. */
export function uniformFilter(v: Float32Array, w: number, h: number, size: number): Float32Array {
  const r = size >> 1;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let k = -r; k <= size - 1 - r; k++) s += v[row + reflect(k, w)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / size;
      s += v[row + reflect(x + size - r, w)] - v[row + reflect(x - r, w)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= size - 1 - r; k++) s += tmp[reflect(k, h) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / size;
      s += tmp[reflect(y + size - r, h) * w + x] - tmp[reflect(y - r, h) * w + x];
    }
  }
  return out;
}

/** Exact Euclidean distance from each 1-pixel to the nearest 0-pixel
 *  (Felzenszwalb & Huttenlocher), like scipy's distance_transform_edt. */
export function edt(m: Mask, w: number, h: number): Float32Array {
  const INF = 1e20;
  const f = new Float64Array(Math.max(w, h));
  const d = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float64Array(Math.max(w, h) + 1);
  const g = new Float64Array(w * h);
  const pass = (n: number) => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = m[y * w + x] ? INF : 0;
    pass(h);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(d[x]);
  }
  return out;
}

/** Convex hull (Andrew's monotone chain) of integer points, counter-clockwise. */
export function convexHull(pts: [number, number][]): [number, number][] {
  if (pts.length < 3) return pts.slice();
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

/** Paint a convex polygon (pixel centres inside or on the edge) into `m`. */
export function fillConvex(m: Mask, w: number, h: number, poly: [number, number][]) {
  if (poly.length < 3) return;
  let y0 = Infinity, y1 = -Infinity;
  for (const [, y] of poly) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(h - 1, Math.floor(y1)); y++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      if ((ay <= y && by >= y) || (by <= y && ay >= y)) {
        if (ay === by) { lo = Math.min(lo, ax, bx); hi = Math.max(hi, ax, bx); }
        else {
          const x = ax + ((y - ay) * (bx - ax)) / (by - ay);
          lo = Math.min(lo, x); hi = Math.max(hi, x);
        }
      }
    }
    for (let x = Math.max(0, Math.ceil(lo - 1e-9)); x <= Math.min(w - 1, Math.floor(hi + 1e-9)); x++) m[y * w + x] = 1;
  }
}
