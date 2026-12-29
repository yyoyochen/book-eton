// What happens to a photo right after the shutter: where to trim it, and
// whether it is too blurry to read well. Slow enough (two full flag searches)
// to run in a worker; see photo-check-worker.ts.

import { detectFlags, VIEW_H, type Detection, type Pixels } from './flags';
import { resizeTo } from './image';
import { correctPage, detectPage, paperBox, type Quad } from './page-correction';

export interface PhotoCheck { corners: Quad | null; soft: boolean }

/** Below this, letters are too smeared to read well. Measured 2026-12-28 on the
 *  8 test photos: sharp ones score .51 and up; blurred until misread letters
 *  went from 3% to 11%, they score .29 to .40. */
export const SOFT_BELOW = 0.42;

/** How crisp the type is, 0 to 1: the steepest step between neighbouring pixels
 *  as a share of the local ink-to-paper contrast, over tiles of the text block.
 *  Contrast is divided out, so a dim photo is not called blurry. Null when
 *  there is too little text to judge. */
export function sharpness(view: Pixels, det: Detection): number | null {
  const { width: w, height: h, data } = view, T = 24;
  const light = (x: number, y: number) => { const i = (y * w + x) * 4; return Math.max(data[i], data[i + 1], data[i + 2]); };
  const scores: number[] = [];
  const v = new Float32Array(T * T), step = new Float32Array(T * T);
  for (let y = 0; y + T <= h; y += T) for (let x = 0; x + T < w; x += T) {
    if (!det.block[(y + T / 2) * w + x + T / 2]) continue;
    for (let b = 0, n = 0; b < T; b++) for (let a = 0; a < T; a++, n++) {
      v[n] = light(x + a, y + b);
      step[n] = Math.abs(v[n] - light(x + a + 1, y + b));
    }
    v.sort(); step.sort();
    const contrast = v[Math.trunc(T * T * 0.95)] - v[Math.trunc(T * T * 0.03)];
    if (contrast >= 30) scores.push(step[Math.trunc(T * T * 0.95)] / contrast);
  }
  if (scores.length < 40) return null;
  scores.sort((a, b) => a - b);
  return scores[scores.length >> 1];
}

export function checkPhoto(photo: Pixels): PhotoCheck {
  const small = detectFlags(resizeTo(photo, 480));
  const whole = resizeTo(photo, Math.min(photo.height, 2 * VIEW_H));
  const wholeView = resizeTo(whole, VIEW_H), wholeDet = detectFlags(wholeView);
  const softIn = (view: Pixels, det: Detection) => { const s = sharpness(view, det); return s !== null && s < SOFT_BELOW; };
  const corners = detectPage(photo, small) ?? paperBox(photo, small);
  if (corners) {
    // Trimming changes the scale flags are found at. A crop that would lose
    // one is dropped: a flag matters more than a tidy edge.
    const view = resizeTo(correctPage(whole, { quarter: 0, corners }), VIEW_H), det = detectFlags(view);
    const owned = (d: Detection) => d.flags.filter((f) => f.owned).length;
    if (owned(det) >= owned(wholeDet)) return { corners, soft: softIn(view, det) };
  }
  return { corners: null, soft: softIn(wholeView, wholeDet) };
}
