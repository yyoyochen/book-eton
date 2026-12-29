// ISBN checks and book lookup. Only the ISBN leaves the phone.
import type { Book } from './db';

export function validIsbn13(code: string): boolean {
  if (!/^97[89]\d{10}$/.test(code)) return false;
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(code[i]) * (i % 2 ? 3 : 1);
  return (10 - (s % 10)) % 10 === Number(code[12]);
}

/** ISBN-10 → ISBN-13 (for typed input). */
export function toIsbn13(raw: string): string | null {
  const s = raw.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (s.length === 13) return validIsbn13(s) ? s : null;
  if (s.length !== 10) return null;
  const core = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}

const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'in', 'on', 'for', 'at', 'by', 'with']);
const CJK = /[㐀-鿿]/;

/** Short id for quote ids: "The Signal and the Noise" → "signal-noise".
 *  Titles with no Latin words fall back to the ISBN. */
export function slugify(title: string, isbn13: string): string {
  const words = title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter((w) => w && !STOP.has(w));
  return words.length ? words.slice(0, 3).join('-') : `isbn-${isbn13}`;
}

export const guessLang = (title: string): Book['lang'] => (CJK.test(title) ? 'chi_tra' : 'eng');

async function getJson(url: string, ms = 8000): Promise<any | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface Found { title: string; author: string; cover?: string; source: Book['source'] }

async function openLibrary(isbn: string): Promise<Found | null> {
  const ed = await getJson(`https://openlibrary.org/isbn/${isbn}.json`);
  if (!ed?.title) return null;
  const names: string[] = [];
  for (const a of (ed.authors ?? []).slice(0, 3)) {
    const au = await getJson(`https://openlibrary.org${a.key}.json`);
    if (au?.name) names.push(au.name);
  }
  if (!names.length && ed.works?.[0]?.key) {
    const work = await getJson(`https://openlibrary.org${ed.works[0].key}.json`);
    for (const a of (work?.authors ?? []).slice(0, 3)) {
      const au = await getJson(`https://openlibrary.org${a.author?.key}.json`);
      if (au?.name) names.push(au.name);
    }
  }
  return {
    title: ed.title, author: names.join(', '), source: 'openlibrary',
    cover: ed.covers?.[0] > 0 ? `https://covers.openlibrary.org/b/id/${ed.covers[0]}-M.jpg` : undefined,
  };
}

async function google(isbn: string): Promise<Found | null> {
  if (__PUBLIC__) return null;
  const r = await getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`);
  const v = r?.items?.[0]?.volumeInfo;
  if (!v?.title) return null;
  return {
    title: v.title,
    author: (v.authors ?? []).join(', '),
    cover: v.imageLinks?.thumbnail?.replace(/^http:/, 'https:'),
    source: 'google',
  };
}

export interface Hit { isbn13: string; title: string; author: string; cover?: string; year?: number }

const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s: string) => plain(s).match(/[\p{L}\p{N}]+/gu) ?? [];
/** One typed letter wrong, missing, extra or swapped still counts ("Epstien"). */
export function near(a: string, b: string): boolean {
  if (a === b || (a.length > 2 && b.startsWith(a))) return true;
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1)
    || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/** How much of what was typed is in the title or author: 0 to 1. */
export function matchScore(query: string, title: string, author: string): number {
  const want = words(query), have = words(title + ' ' + author);
  if (!want.length) return 0;
  const joined = have.join('');
  return want.filter((w) => CJK.test(w) ? joined.includes(w) : have.some((x) => near(w, x))).length / want.length;
}
// Books about the book, sold under its name.
const ABOUT = /\b(summary|summaries|study guide|workbook|analysis|key takeaways|supersummary|companions?|sparknotes|in 30 minutes|trivia|journal)\b/i;

/** The same book in another edition or catalogue: title before the colon, author's last name. */
export const bookKey = (title: string, author: string) =>
  words(title.split(/[:(（：]/)[0]).join(' ') + '|' + (words(author.split(/[,&]/)[0]).pop() ?? '');

/** One entry per book, best match first. */
export function rankHits(query: string, hits: Hit[]): Hit[] {
  const out = new Map<string, Hit & { score: number; at: number }>();
  hits.forEach((hit, at) => {
    let score = matchScore(query, hit.title, hit.author);
    if (score < 0.6) return;
    if (ABOUT.test(hit.title + ' ' + hit.author) && !ABOUT.test(query)) score -= 0.5;
    if (plain(hit.title).startsWith(plain(query).trim())) score += 0.1;
    const key = bookKey(hit.title, hit.author);
    const had = out.get(key);
    if (had) { had.cover ??= hit.cover; had.score = Math.max(had.score, score) + 0.05; }   // listed more than once: the better known one
    else out.set(key, { ...hit, score, at });
  });
  return [...out.values()].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 8).map(({ score: _s, at: _a, ...hit }) => hit);
}

/** Search by title, author or both in Open Library and Apple Books (Google Books no longer answers without a
 *  key). Null when neither could be reached. Only what was typed leaves the phone. */
export async function searchCatalog(query: string): Promise<Hit[] | null> {
  const open = (q: string) => getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=20&fields=title,author_name,isbn,cover_i,first_publish_year`);
  const [ol, apple] = await Promise.all([open(query),
    // Apple's terms tie its results and artwork to promoting its store, so the public build leaves it out
    __PUBLIC__ ? null : getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=ebook&limit=12&country=us`)]);
  if (!ol && !apple) return null;
  const fromOpen = (docs: any[]): Hit[] => docs.flatMap((d) => {
    const ids = (d.isbn ?? []).map((x: string) => toIsbn13(x)).filter(Boolean) as string[];
    const isbn13 = ids.find((x) => /^978[01]/.test(x)) ?? ids[0];
    return isbn13 && d.title ? [{ isbn13, title: d.title, author: (d.author_name ?? []).slice(0, 3).join(', '), year: d.first_publish_year,
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined }] : [];
  });
  // Apple has no ISBN field, but names most cover files after it.
  const fromApple: Hit[] = (apple?.results ?? []).flatMap((r: any) => {
    const isbn13 = /97[89]\d{10}/.exec(r.artworkUrl100 ?? '')?.[0];
    return isbn13 && validIsbn13(isbn13) && r.trackName ? [{ isbn13, title: r.trackName, author: r.artistName ?? '',
      cover: r.artworkUrl100.replace('100x100bb', '400x400bb'), year: Number((r.releaseDate ?? '').slice(0, 4)) || undefined }] : [];
  });
  let hits = [...fromOpen(ol?.docs ?? []), ...fromApple];
  // Open Library wants every word right; Apple forgives a typo, so ask again with the names it found.
  if (!ol?.docs?.length && apple?.results?.length) {
    const best = [...apple.results].sort((a: any, b: any) => matchScore(query, b.trackName, b.artistName) - matchScore(query, a.trackName, a.artistName))[0];
    hits = [...fromOpen((await open(`${best.trackName.split(/[:(]/)[0]} ${best.artistName}`))?.docs ?? []), ...fromApple];
  }
  return rankHits(query, hits);
}

/** Open Library first (as the shelf does), Google Books for what it lacks
 *  (most Taiwanese editions). null → ask the owner to type it once. */
export async function lookup(isbn: string): Promise<Found | null> {
  const [ol, gb] = await Promise.all([openLibrary(isbn), google(isbn)]);
  if (ol) return { ...ol, author: ol.author || gb?.author || '', cover: ol.cover ?? gb?.cover };
  return gb;
}

export function makeBook(isbn13: string, f: Found): Book {
  return {
    isbn13, title: f.title, author: f.author, cover: f.cover, source: f.source,
    lang: guessLang(f.title), slug: slugify(f.title, isbn13),
    scannedAt: new Date().toISOString(), exported: false,
  };
}
