// Pixel-array helpers that run the same in the browser, a worker and Node.
import type { Pixels } from './flags';

export interface RGBA { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }

const chans = (p: Pixels) => p.channels ?? (p.data.length === p.width * p.height * 3 ? 3 : 4);

/** Area-average downscale to `height` px tall (never upscales). Output RGBA. */
export function resizeTo(p: Pixels, height: number): RGBA {
  const c = chans(p);
  if (height >= p.height && c === 4) return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height };
  const s = Math.min(1, height / p.height);
  const W = Math.max(1, Math.round(p.width * s)), H = Math.max(1, Math.round(p.height * s));
  const out = new Uint8ClampedArray(W * H * 4);
  const fx = p.width / W, fy = p.height / H;
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * p.width + x0) * c;
        for (let xx = x0; xx < x1; xx++, i += c) { r += p.data[i]; g += p.data[i + 1]; b += p.data[i + 2]; n++; }
      }
      const o = (y * W + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { data: out, width: W, height: H };
}

/** Rotate by 90° steps. `quarter` 1 = 90° counter-clockwise (like PIL rotate(90)). */
export function rotate(p: Pixels, quarter: 0 | 1 | 2 | 3): RGBA {
  const c = chans(p);
  const { width: w, height: h } = p;
  const W = quarter % 2 ? h : w, H = quarter % 2 ? w : h;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let X: number, Y: number;
      if (quarter === 0) { X = x; Y = y; }
      else if (quarter === 1) { X = y; Y = w - 1 - x; }        // CCW
      else if (quarter === 2) { X = w - 1 - x; Y = h - 1 - y; }
      else { X = h - 1 - y; Y = x; }                            // CW
      const i = (y * w + x) * c, o = (Y * W + X) * 4;
      out[o] = p.data[i]; out[o + 1] = p.data[i + 1]; out[o + 2] = p.data[i + 2]; out[o + 3] = 255;
    }
  }
  return { data: out, width: W, height: H };
}

/** Max of R, G, B as grey (in an RGBA buffer): a translucent coloured flag
 *  over a line drops out, black type stays black. */
export function maxChannel(p: Pixels): RGBA {
  const c = chans(p);
  const n = p.width * p.height;
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.max(p.data[i * c], p.data[i * c + 1], p.data[i * c + 2]);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return { data: out, width: p.width, height: p.height };
}

/** Copy out a rectangle (pixel coords, clamped). */
export function crop(p: RGBA, x0: number, y0: number, x1: number, y1: number): RGBA {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(p.width, Math.ceil(x1)); y1 = Math.min(p.height, Math.ceil(y1));
  const W = Math.max(1, x1 - x0), H = Math.max(1, y1 - y0);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) out.set(p.data.subarray(((y0 + y) * p.width + x0) * 4, ((y0 + y) * p.width + x0 + W) * 4), y * W * 4);
  return { data: out, width: W, height: H };
}

/** Even out the lighting of a grey page: divide by the local paper brightness
 *  (a coarse max, so type never sets it), so shadows, curl and film tint all
 *  become white paper and the type stays dark. `keep(x, y)` false → white. */
export function flatten(g: RGBA, keep?: (x: number, y: number) => boolean): RGBA {
  const { width: w, height: h } = g;
  const S = 16;                                   // background grid cell, px
  const gw = Math.ceil(w / S), gh = Math.ceil(h / S);
  const cell = new Float32Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = g.data[(y * w + x) * 4], c = ((y / S) | 0) * gw + ((x / S) | 0);
    if (v > cell[c]) cell[c] = v;
  }
  // spread the max over neighbouring cells (bridges big letters, headings)
  const bg = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let m = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < gh && xx >= 0 && xx < gw && cell[yy * gw + xx] > m) m = cell[yy * gw + xx];
    }
    bg[y * gw + x] = Math.max(m, 40);
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1.001, Math.max(0, y / S - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let v = 255;
      if (!keep || keep(x, y)) {
        const fx = Math.min(gw - 1.001, Math.max(0, x / S - 0.5)), x0 = fx | 0, tx = fx - x0;
        const b = (bg[y0 * gw + x0] * (1 - tx) + bg[y0 * gw + x0 + 1] * tx) * (1 - ty)
          + (bg[(y0 + 1) * gw + x0] * (1 - tx) + bg[(y0 + 1) * gw + x0 + 1] * tx) * ty;
        const r = g.data[i] / b;                    // 1 = paper
        v = r >= 0.9 ? 255 : Math.max(0, Math.round(255 * (r - 0.35) / 0.55));
      }
      out[i] = out[i + 1] = out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}
