// Runs the photo check off the main thread, so the shutter never waits for it.
import type { Pixels } from './vision/flags';
import type { PhotoCheck } from './vision/photo-check';

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, (check: PhotoCheck) => void>();
const NONE: PhotoCheck = { corners: null, soft: false };

/** Never rejects: a photo that cannot be checked is kept whole. */
export function checkPhotoInBackground(photo: Pixels): Promise<PhotoCheck> {
  const failAll = () => { worker?.terminate(); worker = null; for (const done of waiting.values()) done(NONE); waiting.clear(); };
  return new Promise((resolve) => {
    try {
      if (!worker) {
        worker = new Worker(new URL('./vision/photo-check-worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<{ id: number; check?: PhotoCheck; error?: string }>) => {
          if (data.error) console.error('Photo check failed', data.error);
          waiting.get(data.id)?.(data.check ?? NONE);
          waiting.delete(data.id);
        };
        worker.onerror = failAll;
      }
      const id = next++;
      waiting.set(id, resolve);
      worker.postMessage({ id, photo });
    } catch { failAll(); resolve(NONE); }
  });
}
