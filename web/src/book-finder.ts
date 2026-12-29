// Finding a book by title or author: the owner's own first, then the online catalogues.
import { h, put } from './ui';
import { t } from './i18n';
import { bookKey, lookup, makeBook, matchScore, searchCatalog, toIsbn13, type Hit } from './books';
import { getBook, putBook, type Book } from './db';
import { autoSync } from './sync';

function cover(src: string | undefined) {
  const blank = () => h('span', { class: 'cover-placeholder', 'aria-hidden': 'true' });
  if (!src) return blank();
  const img = h('img', { src, alt: '', loading: 'lazy' });
  img.addEventListener('error', () => img.replaceWith(blank()), { once: true });
  return img;
}
export function bookChoice(b: { title: string; author: string; cover?: string }, sub: string, run: () => void, action?: string) {
  return h('button', { class: 'book-pick', onclick: run },
    h('span', { class: 'chip-cover' }, cover(b.cover)),
    h('span', { class: 'chip-text' }, h('span', { class: 'chip-title' }, b.title), h('span', { class: 'chip-sub' }, sub)),
    action ? h('span', { class: 'pick-action' }, action) : null);
}

/** Keep a found book on the phone; the Mac's shelf gets it with the next sync. */
export async function addFound(hit: Hit, isbn = hit.isbn13): Promise<Book> {
  const known = await getBook(isbn);
  if (known) return known;
  const book = makeBook(isbn, { title: hit.title, author: hit.author, cover: hit.cover, source: 'openlibrary' });
  await putBook(book);
  void autoSync();
  return book;
}

/** Online results that follow what is typed. Books already owned are left out. */
export function catalogResults(mine: () => Book[], pick: (hit: Hit) => void | Promise<void>, action = t('Add')) {
  const box = h('div', { class: 'catalog', hidden: true });
  let turn = 0, timer = 0;
  const say = (text: string, ...more: Node[]) => put(box, h('p', { class: 'catalog-note', role: 'status' }, text), ...more);
  async function search(query: string, mark: number) {
    say(t('Searching online…'));
    const isbn = toIsbn13(query);
    let hits: Hit[] | null;
    if (isbn) { const found = await lookup(isbn); hits = found ? [{ isbn13: isbn, ...found }] : []; }
    else hits = await searchCatalog(query);
    if (mark !== turn || !box.isConnected) return;
    if (!hits) { say(t('Couldn’t reach the online catalogues.'), h('button', { onclick: () => void search(query, ++turn) }, t('Try again'))); return; }
    const own = new Set(mine().map((b) => bookKey(b.title, b.author)));
    const fresh = hits.filter((x) => !own.has(bookKey(x.title, x.author)));
    if (!fresh.length) { if (hits.length) { box.hidden = true; box.replaceChildren(); } else say(t('Nothing found online. Try the title and the author’s last name.')); return; }
    put(box, h('h3', { class: 'catalog-title' }, t('Found online')), ...fresh.map((x) =>
      bookChoice(x, [x.author, x.year].filter(Boolean).join(', '), () => void pick(x), action)));
  }
  return { box, update(query: string) {
    clearTimeout(timer); const mark = ++turn, q = query.normalize('NFKC').trim();
    box.hidden = q.length < (/[㐀-鿿]/.test(q) ? 2 : 3);
    if (box.hidden) { box.replaceChildren(); return; }
    timer = window.setTimeout(() => void search(q, mark), 350);
  } };
}

/** One search field for the owner's books and the catalogues. `rest` shows while nothing is typed. */
export function bookFinder(mine: Book[], pickMine: (b: Book) => void, pickNew: (hit: Hit) => void | Promise<void>, rest: Node[]) {
  const label = t('Search title or author');
  const input = h('input', { type: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', enterKeyHint: 'search' }) as HTMLInputElement;
  const own = h('div', {}), idle = h('div', {}, ...rest);
  const online = catalogResults(() => mine, pickNew);
  input.addEventListener('input', () => {
    const q = input.value.trim();
    idle.hidden = !!q;
    const isbn = toIsbn13(q);
    put(own, ...(!q ? [] : mine.filter((b) => isbn ? b.isbn13 === isbn : matchScore(q, b.title, b.author) === 1).slice(0, 5)
      .map((b) => bookChoice(b, b.author, () => pickMine(b)))));
    online.update(q);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  return h('div', { class: 'book-finder' }, h('div', { class: 'book-search' }, input), own, online.box, idle);
}
