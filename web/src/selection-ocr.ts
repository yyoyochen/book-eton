import type { Line } from './passage';

/** Add newly read lines without changing indices used by existing cards. */
export function mergeSelectedLines(lines: Line[], fresh: Line[], block?: number): void {
  for (const line of fresh) {
    const [x0, y0, x1, y1] = line.box;
    if (x1 <= x0 || y1 <= y0 || !line.text.trim()) continue;
    const overlaps = lines.some(old => {
      const [a, b, c, d] = old.box;
      const vertical = Math.max(0, Math.min(y1, d) - Math.max(y0, b));
      const horizontal = Math.max(0, Math.min(x1, c) - Math.max(x0, a));
      return vertical >= .5 * Math.min(y1 - y0, d - b) && horizontal >= .5 * Math.min(x1 - x0, c - a);
    });
    if (!overlaps) lines.push({ ...line, block });
  }
}
