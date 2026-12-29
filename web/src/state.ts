import { appStorage, studioPreview } from './preview-mode';
// What the app is working on right now.
import { getBook, type Book } from './db';
import type { Pixels } from './vision/flags';
import { leaveLayers } from './layers';

let book: Book | null = null;
export let pendingPhoto: Pixels | null = null;
/** How the pending photo was taken: kept with saved passages, so a poor read
 *  can be traced to the capture (a video frame is far smaller than a photo). */
export interface Capture { source: 'photo' | 'video-frame' | 'file'; width: number; height: number; lens?: string; captureMs?: number; manualOrientation?: boolean }
export let pendingCapture: Capture | null = null;

export async function currentBook(): Promise<Book | null> {
  if (book) return book;
  const isbn = appStorage.getItem('flagscan.book');
  book = isbn ? (await getBook(isbn)) ?? null : null;
  return book;
}

export function setBook(b: Book | null) {
  book = b;
  if (b) {
    appStorage.setItem('flagscan.book', b.isbn13);
    appStorage.setItem('flagscan.recent', JSON.stringify([b.isbn13, ...recentIsbns().filter((i) => i !== b.isbn13)].slice(0, 11)));
    touchBook();
  } else appStorage.removeItem('flagscan.book');
}

/** Books picked most recently first (ISBN-13), for the camera's book switcher. */
export function recentIsbns(): string[] {
  try { return JSON.parse(appStorage.getItem('flagscan.recent') ?? '[]'); } catch { return []; }
}

/** Mark the active book as in use now. */
export function touchBook() { appStorage.setItem('flagscan.book.at', String(Date.now())); }

/** The active book was last used long ago: ask before saving pages to it. */
export const STALE_MS = 2 * 60 * 60 * 1000;
export function bookIsStale(): boolean {
  const at = Number(appStorage.getItem('flagscan.book.at'));
  return !!at && Date.now() - at > STALE_MS;
}

export function setPendingPhoto(p: Pixels | null, c: Capture | null = null) {
  pendingPhoto = p;
  pendingCapture = p ? c ?? { source: 'file', width: p.width, height: p.height } : null;
}

export function go(hash: string, replace = false) {
  leaveLayers(() => {
    if (replace || studioPreview) history.replaceState(null, '', hash);
    else history.pushState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

export function back(previewFallback: string) {
  if (studioPreview) go(previewFallback, true);
  else leaveLayers(() => history.back());
}
