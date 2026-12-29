// Dev-server demo mode: the real app, with a pretend camera and the real
// library from this Mac's Bookshelf, so every screen can be checked without a
// phone. Only loaded by `npm run dev` (see main.ts); never in the built app.
// Data comes from the dev server (scripts/demo-data.ts) and is stored in the
// dev origin's own storage, separate from the phone's library. Sync is not run
// against the real Mac: the dev proxy points at the test server.
import { db, type Book, type Passage } from './db';
import { appStorage } from './preview-mode';

interface DemoData {
  books: { id: string; isbn13: string; title: string; authors: string[]; cover?: string; themes: string[]; dims: { height: number; width: number; thickness: number } | null }[];
  quotes: { isbn13: string; id: string; page: number | null; quote: string; pointsAt: string; flagType: string; countOnPage: number; confidence: number }[];
  pages: string[];
}

const SEED = 'shelf-v1'; // bump to reseed after changing what gets stored
// Flag colours as sampled from real page photos.
const FLAG_COLOURS = [{ hex: '#e265ae', name: 'pink' }, { hex: '#2e9e5b', name: 'green' }, { hex: '#f2b134', name: 'yellow' }, { hex: '#3f8fe0', name: 'blue' }];

async function seed(data: DemoData) {
  if (appStorage.getItem('demo.seed') === SEED) return;
  const d = await db();
  const tx = d.transaction(['books', 'passages', 'photos'], 'readwrite');
  await Promise.all([tx.objectStore('books').clear(), tx.objectStore('passages').clear(), tx.objectStore('photos').clear()]);
  const now = Date.now();
  data.books.forEach((b, i) => {
    const book: Book = {
      isbn13: b.isbn13, title: b.title, author: b.authors.join(', '), cover: b.cover, tags: b.themes,
      lang: /[一-鿿]/.test(b.title) ? 'chi_tra' : 'eng', slug: b.id, source: 'shelf', shelfId: b.id,
      scannedAt: new Date(now - i * 36e5).toISOString(), exported: true,
      dims: b.dims ? { height: b.dims.height, width: b.dims.width, thickness: b.dims.thickness } : undefined,
    };
    void tx.objectStore('books').put(book);
  });
  data.quotes.forEach((q, i) => {
    const p: Passage = {
      id: q.id, isbn13: q.isbn13, page: q.page, quote: q.quote, pointsAt: q.pointsAt,
      flagType: (['arrow-overlay', 'rect-overlay', 'tapped'].includes(q.flagType) ? q.flagType : 'tapped') as Passage['flagType'],
      colour: FLAG_COLOURS[i % FLAG_COLOURS.length], countOnPage: q.countOnPage, confidence: q.confidence,
      rationale: 'demo', photoId: 'demo', savedAt: new Date(now - i * 54e5).toISOString(), exported: true,
    };
    void tx.objectStore('passages').put(p);
  });
  await tx.done;
  // The book with the most quotes is the one "on" the camera.
  const counts = new Map<string, number>();
  for (const q of data.quotes) counts.set(q.isbn13, (counts.get(q.isbn13) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? data.books[0]?.isbn13;
  const recent = [top, ...data.books.slice(0, 6).map((b) => b.isbn13)].filter((x, i, a) => x && a.indexOf(x) === i);
  if (top) appStorage.setItem('flagscan.book', top);
  appStorage.setItem('flagscan.recent', JSON.stringify(recent));
  appStorage.setItem('flagscan.book.at', String(now));
  appStorage.setItem('demo.seed', SEED);
}

/** One of the real page photos, served as the camera. `?page=N` picks another. */
async function fakeCamera(pages: string[]) {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1920; // portrait 9:16, like a phone's back camera
  const g = c.getContext('2d')!;
  const pick = Number(new URLSearchParams(location.search).get('page') ?? 0) || 0;
  const name = pages[Math.abs(pick) % Math.max(pages.length, 1)];
  const img = name ? await new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = `/__demo/pages/${name}`;
  }) : null;
  const draw = () => {
    if (img) {
      const s = Math.max(c.width / img.width, c.height / img.height);
      g.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
    } else {
      g.fillStyle = '#2a2622'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#f4eedd'; g.fillRect(70, 240, 940, 1400);
      g.fillStyle = '#2e9e5b'; g.fillRect(960, 760, 150, 70);
    }
  };
  draw();
  setInterval(draw, 250); // keep frames flowing so the video element stays live
  const stream = c.captureStream(15);
  navigator.mediaDevices.getUserMedia = async () => stream.clone();
}

export async function startDemo() {
  let data: DemoData = { books: [], quotes: [], pages: [] };
  try { data = await (await fetch('/__demo/data.json')).json(); } catch { /* no Bookshelf on this machine */ }
  await fakeCamera(data.pages);
  if (data.books.length) await seed(data);
}
