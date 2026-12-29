import { appStorage, studioPreview } from './preview-mode';
// Talking to the Mac. When the app is opened from the shelf server (over
// Tailscale), barcodes go straight to the library and saved passages are
// sent to the quotes file; anywhere else (no server) the zip export is the
// way across. `exported` on a record means "the Mac has it", whichever way
// it got there.
import { prefs } from './preferences';
import { db, updateBook, type Book } from './db';
import { quoteRecord } from './export';
import { guessLang, slugify } from './books';

const API = '/api/capture/';

export interface ShelfBook {
  id: string;
  isbn13: string;
  title: string;
  authors: string[];
  cover: string | null;
  dimensions_mm: { height: number; width: number; thickness: number } | null;
  dimensions_source: string | null;
}

interface ShelfArtwork {
  isbn13: string;
  format?: Book['format'];
  cover_image?: string;
  spine_image?: string;
  back_cover_image?: string;
  dimensions_mm?: Book['dims'];
}

let artworkCatalog: { until: number; books: Promise<ShelfArtwork[]> } | undefined;

/** Resolve the same prepared cover images used by the Bookshelf's 3D view. */
export async function shelfArtwork(isbn: string): Promise<ShelfArtwork | undefined> {
  if (__PUBLIC__ || studioPreview) return;
  if (!artworkCatalog || artworkCatalog.until <= Date.now()) {
    const books = fetch('/api/books', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
      .then(async (response): Promise<ShelfArtwork[]> => {
        if (!response.ok) throw new Error('Shelf catalog unavailable');
        const entries = await response.json();
        if (!Array.isArray(entries)) throw new Error('Invalid shelf catalog');
        return entries;
      });
    artworkCatalog = { until: Date.now() + 60_000, books };
  }
  const request = artworkCatalog;
  try {
    return (await request.books).find((book) => book?.isbn13 === isbn);
  } catch {
    if (artworkCatalog === request) artworkCatalog = undefined;
  }
}

export type BookReply =
  | { kind: 'shelf'; known: boolean; book: ShelfBook }
  | { kind: 'not-found' }
  | { kind: 'offline' };

let lastError = '';

async function call(path: string, body?: unknown, ms = 8000): Promise<Response | null> {
  if (__PUBLIC__ || studioPreview) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(API + path, body === undefined ? { signal: ctl.signal, cache: 'no-store' } : {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!r.ok) lastError = `${path}: HTTP ${r.status} ${(await r.clone().text().catch(() => '')).slice(0, 160)}`;
    return r;
  } catch (e) {
    lastError = `${path}: ${ctl.signal.aborted ? `no answer in ${ms / 1000}s` : (e as Error).message}`;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Is the shelf server reachable right now? */
export async function onMac(): Promise<boolean> {
  const r = await call('ping', undefined, 3000);
  if (!r?.ok) return false;
  try { return (await r.json()).ok === true; } catch { return false; }
}

/** Ask the shelf about a scanned ISBN. The shelf adds a book it doesn't have
 *  (when the catalogues know it, or `title` is given). */
export async function shelfBook(isbn: string, title?: string, author?: string): Promise<BookReply> {
  const authors = author ? author.split(/\s*[,;、]\s*/).filter(Boolean) : undefined;
  const r = await call('book', { isbn, title, authors }, 30000);    // a new book is enriched first: slow
  if (!r) return { kind: 'offline' };
  if (r.status === 404) return { kind: 'not-found' };
  if (!r.ok) return { kind: 'offline' };
  const j = await r.json();
  return { kind: 'shelf', known: j.known, book: j.book };
}

const toB64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export interface SyncResult { books: number; passages: number; skipped: number; offline: boolean; error?: string }

let running: Promise<SyncResult> | null = null;

/** Send everything the Mac doesn't have yet. One page photo (and its
 *  passages) per request keeps each upload small on a phone connection. */
export function autoSync() {
  if (!__PUBLIC__ && prefs.autoSync) return sync();
}

export function sync(): Promise<SyncResult> {
  running ??= doSync().then(result => {
    if (result.books || result.passages || result.skipped) {
      appStorage.setItem('flagscan.lastSync', new Date().toISOString());
    }
    return result;
  }).finally(() => {
    running = null;
    window.dispatchEvent(new Event('flagscan-sync'));
  });
  return running;
}

async function doSync(): Promise<SyncResult> {
  lastError = "";
  const out: SyncResult = { books: 0, passages: 0, skipped: 0, offline: false };
  if (!(await onMac())) return { ...out, offline: true, error: lastError };
  const d = await db();

  for (const b of (await d.getAll('books')).filter((x) => !x.exported)) {
    const r = await shelfBook(b.isbn13, b.title, b.author);
    if (r.kind === 'offline') return { ...out, offline: true, error: lastError };
    if (await updateBook(b.isbn13, (current) =>
      r.kind === 'shelf' ? withShelf(current, r.book) : { ...current, exported: true })) out.books++;
  }

  const books = new Map((await d.getAll('books')).map((b) => [b.isbn13, b]));
  const waiting = (await d.getAll('passages')).filter((p) => !p.exported && books.has(p.isbn13));
  const byPhoto = new Map<string, typeof waiting>();
  for (const p of waiting) byPhoto.set(p.photoId, [...(byPhoto.get(p.photoId) ?? []), p]);

  for (const [photoId, ps] of byPhoto) {
    const photo = await d.get('photos', photoId);
    const body = {
      passages: ps.map((p) => quoteRecord(p, books.get(p.isbn13)!)),
      photos: photo ? { [`photos/${photoId}.jpg`]: await toB64(photo.blob) } : {},
    };
    const r = await call('passages', body, 120000);
    if (!r?.ok) return { ...out, offline: !r, error: lastError };
    const j = await r.json();
    out.passages += j.added;
    out.skipped += j.skipped.length;
    for (const p of ps) {
      const cur = await d.get('passages', p.id);
      if (cur) await d.put('passages', { ...cur, exported: true });
    }
    if (photo) await d.put('photos', { ...photo, exported: true });
  }
  return out;
}

/** The phone's book, with what the shelf knows about it. */
export function withShelf(b: Book, s: ShelfBook): Book {
  return {
    ...b,
    shelfId: s.id,
    dims: b.dimensionsEdited ? b.dims : s.dimensions_mm ?? b.dims,
    cover: s.cover ?? b.cover,
    exported: true,
  };
}

export function bookFromShelf(isbn13: string, s: ShelfBook, make: (isbn: string, f: { title: string; author: string; cover?: string; source: Book['source'] }) => Book): Book {
  const b = make(isbn13, { title: s.title, author: s.authors.join(', '), cover: s.cover ?? undefined, source: 'shelf' });
  return withShelf(b, s);
}

export const dimsText = (d?: Book['dims']) =>
  d ? `${Math.round(d.height)} × ${Math.round(d.width)} × ${Math.round(d.thickness)} mm` : '';


/** Add every book on the Mac's shelf that this phone doesn't have yet (books only, no quotes). */
export async function loadShelfBooks(): Promise<{ added: number; had: number; noIsbn: number; offline?: boolean }> {
  if (__PUBLIC__) return { added: 0, had: 0, noIsbn: 0, offline: true };
  let shelf: any[];
  try {
    const r = await fetch('/api/books', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    shelf = await r.json();
    if (!Array.isArray(shelf)) throw new Error('not a list');
  } catch { return { added: 0, had: 0, noIsbn: 0, offline: true }; }
  const d = await db();
  const have = new Set((await d.getAll('books')).map((b) => b.isbn13));
  let added = 0, had = 0, noIsbn = 0;
  const base = Date.UTC(2020, 0, 1); // older than anything scanned here, so new scans stay on top
  const tx = d.transaction('books', 'readwrite');
  shelf.forEach((s, i) => {
    if (!s.isbn13 || !s.title) { noIsbn++; return; }
    if (have.has(s.isbn13)) { had++; return; }
    const book: Book = {
      isbn13: s.isbn13, title: s.title, author: (s.authors ?? []).join(', '), cover: s.cover_image ?? undefined,
      format: s.format === 'hardcover' || s.format === 'paperback' ? s.format : undefined,
      publisher: s.publisher || undefined, pageCount: s.page_count || undefined,
      tags: s.themes ?? [], lang: guessLang(s.title), slug: slugify(s.title, s.isbn13), source: 'shelf', shelfId: s.id,
      scannedAt: new Date(base - i * 1000).toISOString(), exported: true, dims: s.dimensions_mm ?? undefined,
    };
    void tx.store.put(book);
    added++;
  });
  await tx.done;
  return { added, had, noIsbn };
}
