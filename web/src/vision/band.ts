// Live outline of the line a flag points at, without OCR: the band of rows
// with type in it that holds the tip, across the text block's width.
import type { Detection, Flag } from './flags';

export interface Band { x0: number; y0: number; x1: number; y1: number }   // fractions

export function lineBand(det: Detection, flag: Flag): Band | null {
  const { w, h, ink, block } = det;
  const tx = Math.round(flag.tip[0] * w), ty = Math.round(flag.tip[1] * h);
  const half = Math.round(w * 0.12);
  const xa = Math.max(0, tx - half), xb = Math.min(w - 1, tx + half);
  const ya = Math.max(0, ty - Math.round(h * 0.04)), yb = Math.min(h - 1, ty + Math.round(h * 0.04));
  const rows: number[] = [];
  for (let y = ya; y <= yb; y++) {
    let n = 0;
    for (let x = xa; x <= xb; x++) if (ink[y * w + x]) n++;
    rows.push(n);
  }
  const peak = Math.max(...rows);
  if (!peak) return null;
  const on = (y: number) => rows[y - ya] > 0.25 * peak;
  // the ink run holding the tip, or the nearest one
  let c = ty;
  for (let d = 0; d <= yb - ya; d++) {
    if (ty - d >= ya && on(ty - d)) { c = ty - d; break; }
    if (ty + d <= yb && on(ty + d)) { c = ty + d; break; }
  }
  if (!on(c)) return null;
  let y0 = c, y1 = c;
  while (y0 > ya && on(y0 - 1)) y0--;
  while (y1 < yb && on(y1 + 1)) y1++;
  // across: the text block's extent on that row, capped so a two-page
  // spread whose blocks touch at the spine doesn't light up both pages.
  // A guide only: the exact words come from OCR once the frame is frozen.
  const row = Math.round((y0 + y1) / 2) * w;
  const cap = Math.round(w * 0.42);
  let x0 = tx, x1 = tx;
  while (x0 > 0 && tx - x0 < cap && block[row + x0 - 1]) x0--;
  while (x1 < w - 1 && x1 - tx < cap && block[row + x1 + 1]) x1++;
  if (x1 - x0 < w * 0.1) { x0 = xa; x1 = xb; }
  return { x0: x0 / w, y0: (y0 - 1) / h, x1: x1 / w, y1: (y1 + 2) / h };
}
