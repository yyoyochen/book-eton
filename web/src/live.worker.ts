// Live flag finding off the main thread, on small camera frames.
import { detectFlags } from './vision/flags';
import { lineBand } from './vision/band';

self.onmessage = (e: MessageEvent<{ id: number; data: Uint8ClampedArray; width: number; height: number }>) => {
  const { id, data, width, height } = e.data;
  const t0 = performance.now();
  const det = detectFlags({ data, width, height, channels: 4 });
  const flags = det.flags.filter((f) => f.owned).map((f) => ({ tip: f.tip, hex: f.hex, band: lineBand(det, f) }));
  (self as unknown as Worker).postMessage({ id, flags, ms: performance.now() - t0 });
};
