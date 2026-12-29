import { expect, it } from 'vitest';
import { straighten, textTilt } from '../src/vision/deskew';

it('detects tilted text without rotating an empty or level page', () => {
  const w = 300, h = 240;
  const page = (slope: number) => {
    const ink = new Uint8Array(w * h);
    for (let line = 30; line < 200; line += 22) for (let x = 20; x < 280; x++) {
      if (x % 15 < 10) for (let dy = 0; dy < 4; dy++) ink[(Math.round(line + slope * (x - 150)) + dy) * w + x] = 1;
    }
    return ink;
  };
  expect(textTilt(new Uint8Array(w * h), w, h)).toBe(0);
  expect(textTilt(page(0), w, h)).toBe(0);
  expect(textTilt(page(Math.tan(5 * Math.PI / 180)), w, h)).toBeCloseTo(5, 0);
});

it('retains the whole photo when straightening', () => {
  const result = straighten({ data: new Uint8ClampedArray(10 * 20 * 4), width: 10, height: 20 }, 5);
  expect(result.width).toBeGreaterThan(10);
  expect(result.height).toBeGreaterThan(20);
});
