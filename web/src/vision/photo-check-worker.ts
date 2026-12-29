import type { Pixels } from './flags';
import { checkPhoto } from './photo-check';

self.onmessage = (event: MessageEvent<{ id: number; photo: Pixels }>) => {
  const { id, photo } = event.data;
  try { self.postMessage({ id, check: checkPhoto(photo) }); }
  catch (error) { self.postMessage({ id, error: String(error) }); }
};
