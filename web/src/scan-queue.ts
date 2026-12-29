import { openDB } from 'idb';
import type { Pixels } from './vision/flags';
import type { Capture } from './state';
import { getBook, type Book } from './db';
import { h } from './ui';
import { t } from './i18n';
import { checkPhotoInBackground } from './photo-check';
import { forgetScan } from './scan-processing';
import { correctPage, fullFrame, type Adjustment } from './vision/page-correction';

/** Pending captures are independent of the active book and survive a reload. */
export interface QueuedScan { id: string; isbn13: string; photo: Pixels; originalPhoto?: Pixels; adjustment?: Adjustment; capture: Capture; created: number; thumbnail?: string; /** looked too blurry to read well */ soft?: boolean }
const summaryOf = (scan: QueuedScan): ScanSummary => ({ id: scan.id, isbn13: scan.isbn13, created: scan.created, soft: scan.soft, thumbnail: scan.thumbnail ?? scanThumbnail(scan.photo) });
/** The list is stored apart from the photos: reading it must not load every full-size photo. */
const queueDb = openDB('book-scan-queue', 2, { async upgrade(db, from, _to, tx) {
  if (from < 1) db.createObjectStore('scans', { keyPath: 'id' });
  const list = db.createObjectStore('list', { keyPath: 'id' });
  if (from >= 1) for await (const cursor of tx.objectStore('scans')) {
    try { void list.put(summaryOf(cursor.value as QueuedScan)); } catch { /* one unreadable photo must not hold back the rest */ }
  }
}, blocked() {
  // Stays until the other one is closed: until then a new photo is only in memory.
  const note = h('div', { class: 'toast show', role: 'alert' }, h('span', {}, t('Eton is open somewhere else. Close the other one before taking photos.')));
  document.body.append(note);
  void queueDb.finally(() => note.remove());
}, blocking(_now, _next, event) { (event.target as IDBDatabase).close(); } });
export type ScanSummary = Pick<QueuedScan, 'id' | 'isbn13' | 'created' | 'soft'> & { thumbnail: string };
async function store(scan: QueuedScan) {
  const tx = (await queueDb).transaction(['scans', 'list'], 'readwrite');
  await Promise.all([tx.objectStore('scans').put(scan), tx.objectStore('list').put(summaryOf(scan)), tx.done]);
}
export async function queuedScans(): Promise<ScanSummary[]> {
  return (await (await queueDb).getAll('list') as ScanSummary[]).sort((a, b) => a.created - b.created);
}
/** The next photo that can be reviewed (its book may have been deleted since), after this one or from the top. */
export async function nextScan(after?: string): Promise<{ scan: ScanSummary; book: Book } | null> {
  const scans = await queuedScans(), at = scans.findIndex((scan) => scan.id === after);
  for (const scan of [...scans.slice(at + 1), ...scans.slice(0, Math.max(0, at))]) {
    const book = await getBook(scan.isbn13);
    if (book) return { scan, book };
  }
  return null;
}
/** The book a waiting photo belongs to, whatever book the camera is on. */
export async function scanBook(id: string): Promise<Book | undefined> {
  const scan = await (await queueDb).get('list', id) as ScanSummary | undefined;
  return scan && getBook(scan.isbn13);
}
export async function getQueuedScan(id: string) { return await (await queueDb).get('scans', id) as QueuedScan | undefined; }
export async function queueScan(isbn13: string, photo: Pixels, capture: Capture) {
  const { corners, soft } = await checkPhotoInBackground(photo);
  const adjustment: Adjustment = { quarter: 0, corners: corners ?? fullFrame() };
  const corrected = corners ? correctPage(photo, adjustment) : photo;
  const scan: QueuedScan = { id: crypto.randomUUID(), isbn13, photo: corrected, originalPhoto: photo, adjustment, capture, created: Date.now(), thumbnail: scanThumbnail(corrected), soft };
  await store(scan);
  return scan;
}
export async function removeQueuedScan(id: string) {
  forgetScan(id);
  const tx = (await queueDb).transaction(['scans', 'list'], 'readwrite');
  await Promise.all([tx.objectStore('scans').delete(id), tx.objectStore('list').delete(id), tx.done]);
}
export async function replaceQueuedScan(id: string, photo: Pixels, capture: Capture, cancelled: () => boolean) {
  const { corners, soft } = await checkPhotoInBackground(photo);
  const adjustment: Adjustment = { quarter: 0, corners: corners ?? fullFrame() };
  const corrected = corners ? correctPage(photo, adjustment) : photo;
  const scan = await getQueuedScan(id);
  if (!scan) throw new Error('Photo no longer exists');
  const replacement = { ...scan, photo: corrected, originalPhoto: photo, adjustment, capture, thumbnail: scanThumbnail(corrected), soft };
  if (cancelled()) return null;
  await store(replacement);
  forgetScan(id);
  return replacement;
}
export let activeScanId: string | null = null;
export function setActiveScanId(id: string | null) { activeScanId = id; }
export let retakeScanId: string | null = null;
export function setRetakeScanId(id: string | null) { retakeScanId = id; }

export function scanThumbnail(photo: Pixels): string {
  const canvas = document.createElement('canvas');
  canvas.width = photo.width; canvas.height = photo.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(photo.data), photo.width, photo.height), 0, 0);
  const thumb = document.createElement('canvas');
  thumb.width = 360; thumb.height = Math.max(1, Math.round(360 * photo.height / photo.width));
  thumb.getContext('2d')!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/jpeg', .7);
}
