// "Erase everything": books, quotes, photos, waiting photos and settings. Only this app's own keys are
// removed, since another app may share the same address.
import { db } from './db';
import { queuedScans, removeQueuedScan } from './scan-queue';

const OWN = /^(flagscan|book-scan|bookish|eton)\b/;

export async function eraseEverything() {
  for (const scan of await queuedScans()) await removeQueuedScan(scan.id);
  const d = await db();
  await Promise.all([d.clear('books'), d.clear('passages'), d.clear('photos')]);
  for (const store of [localStorage, sessionStorage]) {
    for (const key of Object.keys(store)) if (OWN.test(key)) store.removeItem(key);
  }
}
