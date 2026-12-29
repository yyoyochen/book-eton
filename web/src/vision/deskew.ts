import type { RGBA } from './image';

/** Estimate a small page tilt from the alignment of dark text pixels. */
export function textTilt(ink: Uint8Array, width: number, height: number): number {
  const points: [number, number][] = [];
  // Sampling keeps the calculation cheap even on a full-size preview.
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    if (ink[y * width + x]) points.push([x - width / 2, y]);
  }
  if (points.length < 150) return 0;
  let bestAngle = 0, bestScore = 0, zeroScore = 0;
  for (let degrees = -8; degrees <= 8; degrees += 0.5) {
    const slope = Math.tan(degrees * Math.PI / 180);
    const rows = new Uint32Array(height + Math.ceil(width * .3) + 2);
    const offset = Math.ceil(width * .15);
    for (const [x, y] of points) rows[Math.round(y - slope * x) + offset]++;
    let score = 0;
    for (const count of rows) score += count * count;
    if (degrees === 0) zeroScore = score;
    if (score > bestScore) { bestScore = score; bestAngle = degrees; }
  }
  // Avoid turning sparse/noisy images or changing a nearly level page.
  return Math.abs(bestAngle) >= 1 && bestScore > zeroScore * 1.08 ? bestAngle : 0;
}

/** Rotate without cutting any of the photo off. Empty corners are white. */
export function straighten(image: RGBA, degrees: number): RGBA {
  const angle = -degrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const width = Math.ceil(Math.abs(image.width * cos) + Math.abs(image.height * sin));
  const height = Math.ceil(Math.abs(image.height * cos) + Math.abs(image.width * sin));
  const data = new Uint8ClampedArray(width * height * 4); data.fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dx = x - (width - 1) / 2, dy = y - (height - 1) / 2;
    const sx = Math.round(cos * dx + sin * dy + (image.width - 1) / 2);
    const sy = Math.round(-sin * dx + cos * dy + (image.height - 1) / 2);
    if (sx < 0 || sx >= image.width || sy < 0 || sy >= image.height) continue;
    const source = (sy * image.width + sx) * 4, dest = (y * width + x) * 4;
    data[dest] = image.data[source]; data[dest + 1] = image.data[source + 1]; data[dest + 2] = image.data[source + 2];
  }
  return { data, width, height };
}
