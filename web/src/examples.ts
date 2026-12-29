// Adds and removes the example books (example-books.ts). Their covers are drawn by scripts/example-covers.mjs.
import { db, type Book } from './db';
import { appStorage } from './preview-mode';
import { EXAMPLES, ownData } from './example-books';
import { currentBook, recentIsbns, setBook } from './state';

const COLOURS = [{ hex: '#e265ae', name: 'pink' }, { hex: '#3f8fe0', name: 'blue' }, { hex: '#f2b134', name: 'yellow' }];
const art = import.meta.glob<string>('./examples/*.jpg', { query: '?url', import: 'default' });
const FACES = ['front', 'spine', 'back'] as const;

export async function addExamples() {
  const now = Date.now(), at = (n: number) => new Date(now - n * 6e4).toISOString();
  const books = await Promise.all(EXAMPLES.map(async (e, i): Promise<Book> => {
    const photos = await Promise.all(FACES.map(async (face) => {
      const res = await fetch(await art[`./examples/${e.id}-${face}.jpg`]());
      if (!res.ok) throw new Error('No cover');
      return [face, await res.blob()] as const;
    }));
    return { isbn13: `example-${e.id}`, example: true, title: e.title, author: e.author, summary: e.about, format: 'paperback', lang: 'eng', slug: `example-${e.id}`,
      source: 'manual', scannedAt: at(i), exported: false, coverPhotos: Object.fromEntries(photos), dims: { height: 198, width: 132, thickness: e.thickness } };
  }));
  const tx = (await db()).transaction(['books', 'passages'], 'readwrite');
  for (const b of books) void tx.objectStore('books').put(b);
  EXAMPLES.forEach((e, i) => e.quotes.forEach(([place, quote], n) => void tx.objectStore('passages').put({
    id: `example-${e.id}-${n + 1}`, isbn13: `example-${e.id}`, example: place, page: null, quote, pointsAt: '', flagType: 'tapped', colour: COLOURS[n % COLOURS.length],
    countOnPage: 1, confidence: 1, rationale: 'example', photoId: '', savedAt: at(i * 3 + n), exported: false,
  })));
  await tx.done;
}

/** Takes the examples away. A book the reader saved a quote in stays, as an ordinary book. */
export async function removeExamples() {
  const tx = (await db()).transaction(['books', 'passages'], 'readwrite');
  const books = tx.objectStore('books'), passages = tx.objectStore('passages');
  const all = await books.getAll(), quotes = await passages.getAll();
  const keep = new Map(ownData(all, quotes).books.map((b) => [b.isbn13, b]));
  const gone = all.filter((b) => b.example && !keep.has(b.isbn13)).map((b) => b.isbn13);
  for (const p of quotes) if (p.example) void passages.delete(p.id);
  for (const b of all) if (b.example) void (keep.has(b.isbn13) ? books.put(keep.get(b.isbn13)!) : books.delete(b.isbn13));
  await tx.done;
  if (gone.includes((await currentBook())?.isbn13 ?? '')) setBook(null);
  appStorage.setItem('flagscan.recent', JSON.stringify(recentIsbns().filter((i) => !gone.includes(i))));
}
