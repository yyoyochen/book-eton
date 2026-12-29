import { detectFlags, type Detection, type Pixels } from './flags';
import { resizeTo, rotate, type RGBA } from './image';
import { label } from './morph';

export type Point = [number, number];
/** Corners in top-left, top-right, bottom-right, bottom-left order. */
export type Quad = [Point, Point, Point, Point];
export type Adjustment = { quarter: 0 | 1 | 2 | 3; corners: Quad };
export const fullFrame = (): Quad => [[0, 0], [1, 0], [1, 1], [0, 1]];
export function validQuad(q: Quad): boolean {
  if (q.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1)) return false;
  const crosses = q.map((p, i) => {
    const b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    return (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]);
  });
  return crosses.every(c => c > .002);
}

/** Only accept a complete, well-separated page, otherwise keep the frame. */
export function detectPage(photo: Pixels, det: Detection = detectFlags(resizeTo(photo, 480))): Quad | null {
  const { lab, n } = label(det.page, det.w, det.h);
  const sizes = new Uint32Array(n + 1);
  for (const id of lab) sizes[id]++;
  let largest = 0;
  for (let i = 1; i <= n; i++) if (sizes[i] > sizes[largest] || !largest) largest = i;
  if (!largest || sizes[largest] < det.w * det.h * .22 || sizes[largest] > det.w * det.h * .9) return null;
  let inkCount = 0;
  for (let i = 0; i < lab.length; i++) if (lab[i] === largest && det.ink[i]) inkCount++;
  if (inkCount < sizes[largest] * .001) return null;
  const points: Point[] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const scores = [Infinity, -Infinity, -Infinity, Infinity];
  for (let y = 0; y < det.h; y++) for (let x = 0; x < det.w; x++) if (lab[y * det.w + x] === largest) {
    const nx = x / (det.w - 1), ny = y / (det.h - 1), sum = nx + ny, diff = nx - ny;
    const values = [sum, diff, sum, diff];
    for (let i = 0; i < 4; i++) if ((i === 0 || i === 3) ? values[i] < scores[i] : values[i] > scores[i]) { scores[i] = values[i]; points[i] = [nx, ny]; }
  }
  const quad = points as Quad;
  if (!validQuad(quad) || quad.some(([x, y]) => x < .025 || x > .975 || y < .025 || y > .975)) return null;
  const area = Math.abs(quad.reduce((s, p, i) => s + p[0] * quad[(i + 1) % 4][1] - p[1] * quad[(i + 1) % 4][0], 0)) / 2;
  if (area < .22 || sizes[largest] / (det.w * det.h * area) < .8 || sizes[largest] / (det.w * det.h * area) > 1.15) return null;
  // Include a margin for physical tabs just outside the paper.
  const cx = quad.reduce((s, p) => s + p[0], 0) / 4, cy = quad.reduce((s, p) => s + p[1], 0) / 4;
  return quad.map(([x, y]) => [Math.max(0, Math.min(1, cx + (x - cx) * 1.08)), Math.max(0, Math.min(1, cy + (y - cy) * 1.08))]) as Quad;
}

/** A plain rectangle around the paper, for real phone photos: a curved page,
 *  a thumb, tabs and part of the facing page rule out the four clean corners
 *  detectPage needs. Never bends the page and always keeps the text blocks and
 *  the flags lying on them. */
export function paperBox(photo: Pixels, det: Detection = detectFlags(resizeTo(photo, 480))): Quad | null {
  const { w, h } = det;
  let blockCount = 0, bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  const include = (x0: number, y0: number, x1: number, y1: number) => {
    bx0 = Math.min(bx0, x0); by0 = Math.min(by0, y0); bx1 = Math.max(bx1, x1); by1 = Math.max(by1, y1);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (det.block[y * w + x]) { blockCount++; include(x, y, x, y); }
  if (blockCount < .05 * w * h) return null;
  for (const flag of det.flags) if (flag.owned) include(...flag.bbox);
  // Paper is wide and tall; pale skin or floor caught by the page mask only
  // adds short runs, so rows and columns need a fair share of the fullest one.
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (det.page[y * w + x]) { rows[y]++; cols[x]++; }
  const extend = (counts: Uint32Array, from: number, step: -1 | 1) => {
    const need = .3 * Math.max(...counts);
    let edge = from;
    for (let i = from + step; i >= 0 && i < counts.length && counts[i] >= need; i += step) edge = i;
    return edge;
  };
  const pad = .02 * h;
  const x0 = Math.max(0, extend(cols, bx0, -1) - pad), x1 = Math.min(w, extend(cols, bx1, 1) + 1 + pad);
  let y0 = Math.max(0, extend(rows, by0, -1) - pad), y1 = Math.min(h, extend(rows, by1, 1) + 1 + pad);
  // The reader takes a wide image for a sideways photo and turns it, so an
  // upright photo of two open pages has to stay at least as tall as wide.
  if (h >= w && x1 - x0 > y1 - y0) {
    const tall = Math.min(h, (x1 - x0) * 1.02);
    y0 = Math.min(Math.max(0, (y0 + y1 - tall) / 2), h - tall); y1 = y0 + tall;
  }
  if ((x1 - x0) * (y1 - y0) > .92 * w * h) return null;     // nothing worth trimming
  const [l, t, r, b] = [x0 / w, y0 / h, x1 / w, y1 / h];
  return [[l, t], [r, t], [r, b], [l, b]];
}

/** Rectify the selected quadrilateral with a projective transform. */
export function correctPage(photo: Pixels, adjustment: Adjustment): RGBA {
  const image = rotate(photo, adjustment.quarter), q = adjustment.corners;
  if (!validQuad(q)) throw new Error('Invalid crop');
  const p = q.map(([x, y]) => [x * (image.width - 1), y * (image.height - 1)] as Point);
  const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const width = Math.max(1, Math.round(Math.max(distance(p[0], p[1]), distance(p[3], p[2]))) + 1);
  const height = Math.max(1, Math.round(Math.max(distance(p[0], p[3]), distance(p[1], p[2]))) + 1);
  const [a, b, c, d] = p;
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0];
  const dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1];
  const den = dx1 * dy2 - dx2 * dy1;
  const g = Math.abs(den) < 1e-8 ? 0 : (dx3 * dy2 - dx2 * dy3) / den;
  const h = Math.abs(den) < 1e-8 ? 0 : (dx1 * dy3 - dx3 * dy1) / den;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = width === 1 ? 0 : x / (width - 1), v = height === 1 ? 0 : y / (height - 1), z = g * u + h * v + 1;
    const sx = Math.max(0, Math.min(image.width - 1, Math.round(((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + h * d[0]) * v + a[0]) / z)));
    const sy = Math.max(0, Math.min(image.height - 1, Math.round(((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + h * d[1]) * v + a[1]) / z)));
    const src = (sy * image.width + sx) * 4, dst = (y * width + x) * 4;
    data[dst] = image.data[src]; data[dst + 1] = image.data[src + 1]; data[dst + 2] = image.data[src + 2]; data[dst + 3] = 255;
  }
  return { data, width, height };
}
