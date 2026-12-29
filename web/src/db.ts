import { studioPreview } from './preview-mode';
// Everything lives on the phone (IndexedDB) until the Mac has it (sync or export).
import { pageIdPart, pageKey, type PageNo } from './pagenum';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface Book {
  isbn13: string;
  title: string;
  author: string;
  publisher?: string;
  pageCount?: number;
  summary?: string;
  dimensionsEdited?: boolean;
  cover?: string;
  format?: 'hardcover' | 'paperback';
  coverPhotos?: Partial<Record<'front' | 'spine' | 'back', Blob>>;
  tags?: string[];
  lang: 'eng' | 'chi_tra';
  slug: string;
  source: 'openlibrary' | 'google' | 'manual' | 'shelf';
  scannedAt: string;
  exported: boolean;           // the Mac has it (zip export or sync)
  shelfId?: string;            // the shelf's own id, once the Mac has it
  dims?: { height: number; width: number; thickness: number };
  example?: true;              // one of the built-in examples (examples.ts): not the reader's own
  color?: string;              // average cover colour (#rrggbb), read once from the cover image, for the colour sort
}

export interface Passage {
  id: string;                  // <slug>-p<page|XXX>-<nn>
  isbn13: string;
  page: PageNo | null;        // a number, or a roman numeral for front matter
  quote: string;
  favorite?: boolean;
  pointsAt: string;            // the text of the line the flag points at
  flagType: 'arrow-overlay' | 'rect-overlay' | 'tapped';
  colour: { hex: string; name: string } | null;
  countOnPage: number;
  confidence: number;
  rationale: string;
  photoId: string;
  example?: string;            // an example quote, and where in the book it is: "Chapter VI"
  spot?: [number, number, number, number];   // where it is on the page photo (fractions); stays on the phone
  savedAt: string;
  exported: boolean;
  capture?: { source: string; width: number; height: number; lens?: string; ocrWidth: number; ocrHeight: number; ocrConf: number };
}

export interface Photo { id: string; isbn13: string; page: PageNo | null; blob: Blob; originalBlob?: Blob; exported: boolean }

interface Schema extends DBSchema {
  books: { key: string; value: Book };
  passages: { key: string; value: Passage; indexes: { isbn13: string } };
  photos: { key: string; value: Photo };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;
export function db() {
  dbp ??= openDB<Schema>(studioPreview ? 'book-scan-design-preview' : 'flagscan', 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'isbn13' });
      d.createObjectStore('passages', { keyPath: 'id' }).createIndex('isbn13', 'isbn13');
      d.createObjectStore('photos', { keyPath: 'id' });
    },
  });
  return dbp;
}

export const getBook = async (isbn: string) => (await db()).get('books', isbn);
export const putBook = async (b: Book) => {
  if (__PUBLIC__) void navigator.storage?.persist?.().catch(() => {});   // ask the browser to keep the data
  return (await db()).put('books', b);
};
// Merge edits with the latest record, including changes made while sync was in flight.
export async function updateBook(isbn: string, change: (book: Book) => Book) {
  const tx = (await db()).transaction('books', 'readwrite');
  const book = await tx.store.get(isbn);
  if (book) await tx.store.put(change(book));
  await tx.done;
  return !!book;
}

export const allBooks = async () => (await (await db()).getAll('books')).sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));
export const passagesOf = async (isbn: string) =>
  (await (await db()).getAllFromIndex('passages', 'isbn13', isbn)).sort((a, b) => pageKey(a.page) - pageKey(b.page) || a.id.localeCompare(b.id));
export const allPassages = async () => (await db()).getAll('passages');
export const putPhoto = async (p: Photo) => (await db()).put('photos', p);
export const getPhoto = async (id: string) => (await db()).get('photos', id);

/** Next free id for this book and page, never reusing one already given out. */
export async function newPassageId(book: Book, page: PageNo | null): Promise<string> {
  const pg = pageIdPart(page);
  const stem = `${book.slug}-p${pg}-`;
  const taken = new Set((await passagesOf(book.isbn13)).map((p) => p.id));
  for (let n = 1; ; n++) {
    const id = stem + String(n).padStart(2, '0');
    if (!taken.has(id)) return id;
  }
}

export async function savePassage(p: Passage) { await (await db()).put('passages', p); }
export const getPassage = async (id: string) => (await db()).get('passages', id);
/** Remove a passage but keep its page photo (it is being re-saved). */
export const removePassageOnly = async (id: string) => (await db()).delete('passages', id);

/**
 * Change a saved quote. The page is part of its id until the Mac has it; after that the id must stay,
 * or the Mac would keep both. Returns the id it has now.
 */
export async function changePassage(current: Passage, quote: string, page: PageNo | null): Promise<string> {
  const book = page !== current.page && !current.exported ? await getBook(current.isbn13) : undefined;
  if (!book) { await savePassage({ ...current, quote, page }); return current.id; }
  const id = await newPassageId(book, page);
  await savePassage({ ...current, quote, page, id });   // the new one first: never neither
  await removePassageOnly(current.id);
  return id;
}

/** Everything deletePassage took away, so it can be put back. */
export interface DeletedPassage { passage: Passage; photo?: Photo }

export async function deletePassage(id: string): Promise<DeletedPassage | undefined> {
  const d = await db();
  const p = await d.get('passages', id);
  await d.delete('passages', id);
  if (!p) return;
  // drop the page photo once nothing points at it
  if ((await d.getAll('passages')).some((q) => q.photoId === p.photoId)) return { passage: p };
  const photo = await d.get('photos', p.photoId);
  await d.delete('photos', p.photoId);
  return { passage: p, photo };
}

/** Undo deletePassage: the same records under the same ids. A newer passage that has taken the id is left alone. */
export async function restorePassage({ passage, photo }: DeletedPassage): Promise<boolean> {
  const tx = (await db()).transaction(['passages', 'photos'], 'readwrite');
  const free = !(await tx.objectStore('passages').get(passage.id));
  if (free) {
    if (photo) await tx.objectStore('photos').put(photo);
    await tx.objectStore('passages').put(passage);
  }
  await tx.done;
  return free;
}

export async function deleteBook(isbn: string) {
  for (const p of await passagesOf(isbn)) await deletePassage(p.id);
  await (await db()).delete('books', isbn);
}
