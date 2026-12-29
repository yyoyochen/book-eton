import { existsSync, readFileSync, readdirSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { blockCrops, gutterPaths, processPage } from '../src/pipeline';
import type { Line } from '../src/passage';
import { detectFlags, type Pixels, VIEW_H } from '../src/vision/flags';
import { resizeTo, type RGBA } from '../src/vision/image';
import { paperBox } from '../src/vision/page-correction';
import { checkPhoto, SOFT_BELOW, sharpness } from '../src/vision/photo-check';

/** Dark desk, one page of "type" running off the right edge of the frame, so
 *  the four-corner crop cannot apply. */
function pagePhoto(width = 660, height = 1100) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, paper = x > 120 && y > 180 && y < 960;
    const ink = paper && x > 170 && x < 610 && y > 240 && y < 900 && y % 20 < 9 && x % 9 < 4;
    data[i] = data[i + 1] = data[i + 2] = ink ? 30 : paper ? 225 : 40; data[i + 3] = 255;
  }
  return { data, width, height };
}
function blurred(p: RGBA, radius: number): RGBA {
  let src = Float32Array.from(p.data);
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const out = new Float32Array(src.length);
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const X = Math.min(p.width - 1, Math.max(0, x + k * dx)), Y = Math.min(p.height - 1, Math.max(0, y + k * dy));
        sum += src[(Y * p.width + X) * 4 + c];
      }
      out[(y * p.width + x) * 4 + c] = sum / (2 * radius + 1);
    }
    src = out;
  }
  return { data: Uint8ClampedArray.from(src), width: p.width, height: p.height };
}

it('trims the desk around a page that runs off the frame, keeping every line', () => {
  const quad = paperBox(pagePhoto())!;
  expect(quad).not.toBeNull();
  const [[left, top], , [right, bottom]] = quad;
  expect(left).toBeGreaterThan(.08); expect(left).toBeLessThan(170 / 660);
  expect(top).toBeGreaterThan(.08); expect(top).toBeLessThan(240 / 1100);
  expect(right).toBeGreaterThan(610 / 660);
  expect(bottom).toBeGreaterThan(900 / 1100); expect(bottom).toBeLessThan(.95);
});

it('scores blurred type as soft and crisp type as fine, in any light', () => {
  const sharp = pagePhoto(), dim = { ...sharp, data: sharp.data.map((v, i) => (i % 4 === 3 ? 255 : v * .7)) };
  const score = (p: RGBA) => { const view = resizeTo(p, VIEW_H); return sharpness(view, detectFlags(view)); };
  expect(score(sharp)!).toBeGreaterThan(SOFT_BELOW);
  expect(score(dim)!).toBeGreaterThan(SOFT_BELOW);
  expect(score(blurred(sharp, 2))!).toBeLessThan(SOFT_BELOW);
  expect(checkPhoto({ data: new Uint8ClampedArray(660 * 1100 * 4).fill(255), width: 660, height: 1100 })).toEqual({ corners: null, soft: false });
});

it('follows a slanted spine row by row', () => {
  const width = 200, height = 300, data = new Uint8ClampedArray(width * height * 4).fill(255);
  const spine = (y: number) => 40 + Math.round(y / 10);
  for (let y = 0; y < height; y++) for (let d = 0; d < 2; d++) data.set([20, 20, 20, 255], (y * width + spine(y) + d) * 4);
  const paths = gutterPaths({ data, width, height }, 0, 0, width - 1, height - 1);
  expect(paths.length).toBeGreaterThan(0);
  const { top, at } = paths[0];
  for (const y of [20, 150, 280]) expect(Math.abs(at[y - top] - spine(y))).toBeLessThanOrEqual(2);
});

describe('a book photographed sideways', () => {
  const line = (conf: number): Line => ({ text: 'some words on a line', conf, box: [.2, .3, .8, .33] });
  const read = (byTurn: number[], manualOrientation = false) => {
    let call = 0;
    return processPage(pagePhoto(), async () => [line(byTurn[Math.min(call++, byTurn.length - 1)])], undefined, undefined, { manualOrientation });
  };
  it('is turned when the upright read is nonsense', async () => { expect((await read([.1, .2, .9])).quarter).toBe(3); });
  it('stays upright on a weak read, a small gain, or a hand-turned photo', async () => {
    expect((await read([.55, .9, .9])).quarter).toBe(0);
    expect((await read([.4, .6, .6])).quarter).toBe(0);
    expect((await read([.1, .9, .9], true)).quarter).toBe(0);
  });
});

// The owner's own photos stay on this Mac: EVAL=1 npx vitest run test/photo-check.test.ts
const FULL = new URL('../testdata/private/full/', import.meta.url);
describe.skipIf(!process.env.EVAL || !existsSync(FULL))('on the 8 real photos', () => {
  it('crops every one, keeps all its flags and text, and calls none soft', () => {
    for (const file of readdirSync(FULL).filter((f) => f.endsWith('.jpg'))) {
      const raw = jpeg.decode(readFileSync(new URL(file, FULL)), { useTArray: true, maxMemoryUsageInMB: 1024 });
      const photo: Pixels = { data: raw.data, width: raw.width, height: raw.height, channels: 4 };
      const { corners, soft } = checkPhoto(photo);
      expect(corners, file).not.toBeNull();
      expect(soft, file).toBe(false);
      const view = resizeTo(photo, VIEW_H), det = detectFlags(view);
      for (const c of blockCrops(det, view)) {
        expect(corners![0][0] * det.w, file).toBeLessThanOrEqual(c.bx0); expect(corners![2][0] * det.w, file).toBeGreaterThanOrEqual(c.bx1);
        expect(corners![0][1] * det.h, file).toBeLessThanOrEqual(c.by0); expect(corners![2][1] * det.h, file).toBeGreaterThanOrEqual(c.by1);
      }
    }
  }, 60_000);
});
