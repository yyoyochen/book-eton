import { expect, it } from 'vitest';
import { correctPage, detectPage, fullFrame, validQuad } from '../src/vision/page-correction';

it('preserves the original geometry when the full frame is selected', () => {
  const data = new Uint8ClampedArray(4 * 3 * 4);
  for (let i = 0; i < 12; i++) { data[i * 4] = i * 10; data[i * 4 + 3] = 255; }
  const result = correctPage({ data, width: 4, height: 3 }, { quarter: 0, corners: fullFrame() });
  expect([result.width, result.height]).toEqual([4, 3]);
  expect(result.data).toEqual(data);
});

it('rotates the original and rejects crossed corners', () => {
  const image = { data: new Uint8ClampedArray(4 * 3 * 4).fill(255), width: 4, height: 3 };
  const rotated = correctPage(image, { quarter: 1, corners: fullFrame() });
  expect([rotated.width, rotated.height]).toEqual([3, 4]);
  expect(validQuad([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(false);
  expect(detectPage(image)).toBeNull();
});

it('maps the corners of a perspective crop onto its rectangular result', () => {
  const width = 20, height = 20, data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mark = (x: number, y: number, value: number) => { data[(y * width + x) * 4] = value; };
  mark(2, 2, 10); mark(17, 3, 20); mark(16, 17, 30); mark(3, 16, 40);
  const result = correctPage({ data, width, height }, { quarter: 0, corners: [[2/19, 2/19], [17/19, 3/19], [16/19, 17/19], [3/19, 16/19]] });
  const at = (x: number, y: number) => result.data[(y * result.width + x) * 4];
  expect([at(0, 0), at(result.width - 1, 0), at(result.width - 1, result.height - 1), at(0, result.height - 1)]).toEqual([10, 20, 30, 40]);
});

it('detects a complete light page and leaves a frame-filling page alone', () => {
  const width = 320, height = 400, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, light = x > 50 && x < 270 && y > 50 && y < 350;
    const ink = light && y > 90 && y < 300 && y % 18 < 3 && x > 85 && x < 235 && x % 12 < 8;
    data[i] = data[i + 1] = data[i + 2] = light && !ink ? 230 : 35; data[i + 3] = 255;
  }
  const quad = detectPage({ data, width, height });
  expect(quad).not.toBeNull();
  expect(quad![0][0]).toBeLessThan(.2);
  expect(quad![2][0]).toBeGreaterThan(.8);
  expect(detectPage({ data: new Uint8ClampedArray(width * height * 4).fill(255), width, height })).toBeNull();
});
