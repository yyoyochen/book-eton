// Bugs found on the owner's phone (2026-12-07).
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { colourName, detectFlags, type Detection, VIEW_H } from '../src/vision/flags';
import { resizeTo } from '../src/vision/image';
import { blockCrops } from '../src/pipeline';

describe('no flag found', () => {
  it('still reads the largest text block, so a line can be tapped', () => {
    const w = 100, h = 100;
    const block = new Uint8Array(w * h), text = new Uint8Array(w * h);
    const rect = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { block[y * w + x] = 1; text[y * w + x] = 1; }
    };
    rect(10, 10, 70, 80);          // the page
    rect(85, 5, 95, 15);           // something small
    const det = { flags: [], w, h, page: block, text, block, ink: new Uint8Array(w * h) } as unknown as Detection;
    const view = { data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h };
    const crops = blockCrops(det, view);
    expect(crops.length).toBe(1);
    expect(crops[0].by0).toBe(10);
    expect(crops[0].by1).toBe(79);
  });
});

// The phone photo itself is private (a book page), kept in git-ignored testdata.
const SHOT = new URL('../testdata/private/phone/shot1-1100.jpg', import.meta.url);
describe.skipIf(!existsSync(SHOT))('dim phone photo, green arrow flag', () => {
  it('finds the flag on low-contrast type', () => {
    const raw = jpeg.decode(readFileSync(SHOT), { useTArray: true });
    const det = detectFlags({ data: raw.data, width: raw.width, height: raw.height, channels: 4 });
    const owned = det.flags.filter((f) => f.owned);
    expect(owned.length).toBe(1);
    expect(Math.abs(owned[0].tip[0] - 0.632)).toBeLessThan(0.03);
    expect(Math.abs(owned[0].tip[1] - 0.489)).toBeLessThan(0.03);
    expect(colourName(owned[0].hue, owned[0].hex)).toBe('green');
  });
});

// 2026-12-14: tilted spread, right page soft at the top and at the line ends,
// lime arrow flag at "The Birthday Paradox" and a row of tabs from other
// leaves on the fore-edge. Fixture is the photo area cropped from a phone
// screenshot of the review screen (lower quality than a real capture).
const SHOT2 = new URL('../testdata/private/phone/shot2-screenshot-crop.jpg', import.meta.url);
describe.skipIf(!existsSync(SHOT2))('soft right page, lime arrow flag', () => {
  it('owns the arrow and none of the fore-edge tabs', () => {
    const raw = jpeg.decode(readFileSync(SHOT2), { useTArray: true });
    const view = resizeTo({ data: new Uint8ClampedArray(raw.data), width: raw.width, height: raw.height }, VIEW_H);
    const det = detectFlags(view);
    const owned = det.flags.filter((f) => f.owned);
    expect(owned.length).toBe(1);
    expect(Math.abs(owned[0].tip[0] - 0.692)).toBeLessThan(0.03);
    expect(Math.abs(owned[0].tip[1] - 0.422)).toBeLessThan(0.03);
    expect(colourName(owned[0].hue, owned[0].hex)).toBe('green');
  });
});

// A flag extending to the image edge must keep its full shape for ownership.
const BLUE_SHOT = new URL('../testdata/private/phone/blue-flag-review-crop.jpg', import.meta.url);
describe.skipIf(!existsSync(BLUE_SHOT))('flag at the page edge', () => {
  it('recognizes the flag in several colors without owning other page tabs', () => {
    const raw = jpeg.decode(readFileSync(BLUE_SHOT), { useTArray: true });
    for (const channels of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) {
      const pixels = new Uint8ClampedArray(raw.data);
      for (let y = 370; y < 430; y++) {
        for (let x = 435; x < raw.width; x++) {
          const i = (y * raw.width + x) * 4;
          const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
          pixels[i] = rgb[channels[0]];
          pixels[i + 1] = rgb[channels[1]];
          pixels[i + 2] = rgb[channels[2]];
        }
      }
      const view = resizeTo({ data: pixels, width: raw.width, height: raw.height }, VIEW_H);
      const owned = detectFlags(view).flags.filter((flag) => flag.owned);
      expect(owned).toHaveLength(1);
      expect(owned[0].tip[0]).toBeGreaterThan(0.75);
      expect(owned[0].tip[1]).toBeGreaterThan(0.48);
      expect(owned[0].tip[1]).toBeLessThan(0.58);
    }
  });
});
