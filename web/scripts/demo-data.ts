// Dev server only: hands the demo mode real data from this Mac, so the preview
// shows the real library instead of made-up books.
//   /__demo/data.json      books from the Bookshelf, its quotes, the page photos
//   /__demo/covers/<file>  Bookshelf cover images
//   /__demo/pages/<file>   the private test page photos (pretend camera)
// Nothing here is bundled into the built app.
import { existsSync, readFileSync, readdirSync, createReadStream } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const web = resolve(import.meta.dirname, '..');
const SHELF = process.env.BOOKSHELF ?? resolve(web, '../../bookshelf');
const BOOKS = join(SHELF, 'shelf/data/books.json');
const COVERS = join(SHELF, 'shelf/data/covers');
const QUOTES = join(SHELF, 'quotes/data/quotes.jsonl');
const PAGES = join(web, 'testdata/private/full');

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, ' ').trim();

function data() {
  const raw: any[] = existsSync(BOOKS) ? JSON.parse(readFileSync(BOOKS, 'utf8')) : [];
  const books = raw.filter((b) => b.isbn13 && b.title).map((b) => ({
    id: b.id, isbn13: b.isbn13, title: b.title, authors: b.authors ?? [],
    cover: b.cover_image ? `/__demo/covers/${basename(b.cover_image)}` : undefined,
    themes: b.themes ?? [], dims: b.dimensions_mm ?? null,
  }));
  const quotes = existsSync(QUOTES) ? readFileSync(QUOTES, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try {
      const q = JSON.parse(l);
      const t = norm(q.book?.title ?? '');
      const book = books.find((b) => norm(b.title) === t) ?? books.find((b) => t && (norm(b.title).startsWith(t) || t.startsWith(norm(b.title))));
      return book ? [{ isbn13: book.isbn13, id: q.id, page: q.page ?? null, quote: q.quote, pointsAt: q.flag?.points_at ?? '',
        flagType: q.flag?.type ?? 'tapped', countOnPage: q.flag?.count_on_page ?? 1, confidence: q.confidence ?? 0.9 }] : [];
    } catch { return []; }
  }) : [];
  const pages = existsSync(PAGES) ? readdirSync(PAGES).filter((f) => /\.jpe?g$/i.test(f)).sort() : [];
  return { books, quotes, pages };
}

function file(dir: string, name: string) {
  const path = join(dir, basename(decodeURIComponent(name)));
  return path.startsWith(dir) && existsSync(path) ? path : null;
}

export const demoData = (): Plugin => ({
  name: 'book-scan-demo-data',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__demo', (req, res, next) => {
      const url = (req.url ?? '').split('?')[0];
      if (url === '/data.json') {
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify(data()));
      }
      const m = url.match(/^\/(covers|pages)\/(.+)$/);
      const path = m && file(m[1] === 'covers' ? COVERS : PAGES, m[2]);
      if (!path) return next();
      res.setHeader('content-type', 'image/jpeg');
      res.setHeader('cache-control', 'max-age=3600');
      createReadStream(path).pipe(res);
    });
  },
});
