// Books scanned, passages saved, and the export.
import { attachEton } from '../eton-header';
import { dismissToast, h, put, toast } from '../ui';
import { showLayer } from '../layers';
import { savedIdChanged } from '../review-session';
import { parsePage } from '../pagenum';
import { confirmDialog } from '../dialog';
import { icon } from '../icons';
import { navPill } from '../nav';
import { t } from '../i18n';
import { allBooks, allPassages, deleteBook, deletePassage, getBook, getPassage, restorePassage, savePassage, passagesOf, updateBook, type Book, type Passage, changePassage } from '../db';
import { back, currentBook, go, setBook } from '../state';
import { coverSrc } from '../cover-src';
import { addExamples, removeExamples } from '../examples';
import { langPicker } from './camera';
import { prefs, updatePrefs } from '../preferences';
import { sortStretch } from '../sort-field';
import { bookModel } from './book-model';
import { bookEditor } from './book-edit';
import { addFound, catalogResults } from '../book-finder';
import { quotePhoto } from '../quote-photo';

let pinching = false; // a second finger is down: no long-press, no tap
let ignoreClicksUntil = 0;
let repaint: (() => void) | null = null; // redraws the quotes on whichever library screen is showing

/** No confirm for a single quote: it goes at once, and the toast can put it back. */
async function deleteQuote(id: string) {
  const removed = await deletePassage(id);
  repaint?.();
  if (!removed) return;
  toast(!__PUBLIC__ && removed.passage.exported ? t('Deleted from the phone. Still on your Mac.') : t('Quote deleted'), undefined, {
    label: t('Undo'), undo: true,
    run: () => void restorePassage(removed)
      .then((restored) => { if (restored) repaint?.(); else toast(t('Couldn’t restore this quote.')); })
      .catch(() => toast(t('Couldn’t restore this quote.'))),
  });
}

function pinnedHeader(title: string, meta?: HTMLElement, leading?: HTMLButtonElement) {
  return h('div', { class: 'library-header' },
    h('header', { class: 'bar' }, leading,
      h('div', { class: 'bar-title' }, h('strong', {}, title))),
    meta,
    h('div', { class: 'eton-slot', 'aria-hidden': 'true' }));
}

export async function libraryScreen(root: HTMLElement, isbn?: string, view: 'library' | 'tabs' = 'library'): Promise<() => void> {
  if (isbn) return bookScreen(root, isbn);
  const refresh = () => { void libraryScreen(root, undefined, view); };
  const books = await allBooks();
  const passages = await allPassages();
  const actions = h('dialog', { class: 'book-actions', 'aria-labelledby': 'book-actions-title' });

  const counts = new Map<string, number>();
  for (const book of books) {
    for (const tag of book.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const tags = [...counts.keys()].sort((a, b) => a.localeCompare(b));

  function showActions(b: Book) {
    if (actions.open || !actions.isConnected) return;
    const remove = h('button', { class: 'link danger', onclick: async () => {
      remove.disabled = true;
      try {
        if (await confirmDeleteBook(b.isbn13) && actions.isConnected) {
          actions.close();
          refresh();
        }
      } finally {
        remove.disabled = false;
        if (actions.open) remove.focus(); // disabled buttons drop focus
      }
    } }, t('Delete'));
    const selected = new Set(b.tags);
    const options = h('div', { class: 'tag-options', role: 'group', 'aria-label': t('Collections') });
    const buttons = new Map<string, HTMLButtonElement>();
    function option(name: string) {
      const button = h('button', { 'aria-pressed': String(selected.has(name)), onclick: () => {
        if (selected.has(name)) selected.delete(name);
        else selected.add(name);
        button.setAttribute('aria-pressed', String(selected.has(name)));
      } }, name);
      buttons.set(name, button);
      options.append(button);
    }
    tags.forEach(option);
    const input = h('input', { placeholder: t('New collection'), 'aria-label': t('New collection'), maxLength: 48, autocomplete: 'off' });
    function addTag() {
      const value = input.value.normalize('NFKC').trim().replace(/\s+/g, ' ');
      if (!value) return;
      const name = [...buttons.keys()].find((tag) => tag.toLowerCase() === value.toLowerCase()) ?? value;
      selected.add(name);
      if (!buttons.has(name)) option(name);
      const button = buttons.get(name)!;
      button.setAttribute('aria-pressed', 'true');
      button.scrollIntoView({ block: 'nearest' });
      input.value = '';
    }
    const add = h('form', { class: 'new-tag', onsubmit: (e: Event) => {
      e.preventDefault();
      addTag();
      input.focus();
    } }, input, h('button', { type: 'submit' }, t('Add')));
    const error = h('div', { role: 'alert', class: 'warn small' });
    const save = h('button', { class: 'primary', onclick: async () => {
      addTag();
      save.disabled = true;
      try {
        const saved = await updateBook(b.isbn13, (current) => ({ ...current, tags: [...selected] }));
        if (!saved) throw new Error('Missing book');
        if (actions.isConnected) {
          actions.close();
          refresh();
        }
      } catch {
        error.textContent = t('Couldn’t save collections.');
        save.disabled = false;
      }
    } }, t('Save'));
    actions.replaceChildren(
      h('h2', { id: 'book-actions-title' }, b.title),
      h('h3', {}, t('Collections')), options, add, error,
      h('div', { class: 'row end' }, remove,
        h('button', { onclick: () => actions.close(), autofocus: true }, t('Cancel')), save));
    showLayer(actions);
  }

  async function tryExamples(button: HTMLButtonElement) {
    button.disabled = true;
    try { await addExamples(); refresh(); }
    catch { button.disabled = false; toast(t('Couldn’t load the examples. Check the connection and try again.')); }
  }
  async function dropExamples() {
    try { await removeExamples(); toast(t('Examples removed')); refresh(); }
    catch { toast(t('Couldn’t remove the examples. Try again.')); }
  }

  function bookRow(b: Book) {
    const mine = passages.filter((p) => p.isbn13 === b.isbn13);
    const nNew = __PUBLIC__ ? 0 : mine.filter((p) => !p.exported).length;
    let press: { x: number; y: number; timer: number } | undefined;
    let held = false;

    function cancelPress() {
      if (press) window.clearTimeout(press.timer);
      press = undefined;
    }

    const openBook = h('button', { class: 'book-row', 'data-isbn': b.isbn13, onclick: (e: MouseEvent) => {
      if (Date.now() < ignoreClicksUntil) return;
      if (!held || e.detail === 0) {
        history.replaceState({ ...history.state, libraryReturnScroll: window.scrollY }, '');
        go(`#/library/${b.isbn13}`);
      }
    } },
    coverOrBlank(b),
    h('span', {},
      h('strong', {}, b.title), h('span', { class: 'muted author' }, b.author),
      h('span', { class: 'small' }, !mine.length ? null : mine.length === 1 ? t('1 quote') : t('{n} quotes', { n: mine.length }),
        nNew ? h('span', { class: 'badge' }, t('{n} new', { n: nNew })) : null)));
    openBook.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      cancelPress();
      held = false;
      if (e.pointerType === 'mouse' || pinching) return;
      press = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => {
        cancelPress();
        if (pinching) return;
        held = true;
        navigator.vibrate?.(15); // short buzz; Android Chrome only, iOS ignores it
        showActions(b);
      }, 500) };
    });
    openBook.addEventListener('pointermove', (e) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress();
    });
    for (const event of ['pointerup', 'pointerleave', 'pointercancel']) {
      openBook.addEventListener(event, cancelPress);
    }
    openBook.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      cancelPress();
      held = true;
      showActions(b);
    });
    // Tap opens the book; press and hold opens its options. The button below is for screen readers and keyboards only.
    return h('li', {}, openBook,
      h('button', { class: 'book-menu', 'aria-label': t('Actions for {title}', { title: b.title }),
        'aria-haspopup': 'dialog', onclick: () => showActions(b) }));
  }

  let shownQuotes = 0; // how many quotes the current search shows (the big number on the Quotes page)
  function savedTabs(query: string, clear: () => void) {
    shownQuotes = 0;
    if (!passages.length) return emptyState(t('No quotes yet. Photograph a page with your tabs on it and save the lines you marked.'), t('Take a photo'), () => go('#/'));
    const newest = [...passages].sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.id.localeCompare(b.id));
    const needle = query.normalize('NFKC').trim().toLowerCase();
    const shown = needle ? newest.filter((p) => {
      const book = books.find((item) => item.isbn13 === p.isbn13);
      return (p.quote + ' ' + (book?.title ?? '') + ' ' + (book?.author ?? '')).normalize('NFKC').toLowerCase().includes(needle);
    }) : newest;
    shownQuotes = shown.length;
    if (!shown.length) return noMatch(query, t('quotes'), clear);
    const groups = new Map<string, Passage[]>();
    for (const passage of shown) {
      const group = groups.get(passage.isbn13) ?? [];
      group.push(passage);
      groups.set(passage.isbn13, group);
    }
    const ordered = [...groups];
    if (prefs.quotesSort === 'title') {
      const nameOf = (isbn: string) => (books.find((item) => item.isbn13 === isbn)?.title ?? isbn).normalize('NFKC');
      // the order of the book itself
      const place = (p: Passage) => p.page === null ? 1e6 : typeof p.page === 'number' ? p.page : -1;
      for (const [, list] of ordered) list.sort((a, b) => place(a) - place(b) || a.savedAt.localeCompare(b.savedAt));
      ordered.sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0]), undefined, { sensitivity: 'base', numeric: true }));
    }
    return h('div', { class: 'quote-groups' }, ordered.map(([isbn, quotes]) => {
      const book = books.find((item) => item.isbn13 === isbn);
      return h('section', { class: 'quote-group' },
        h('div', { class: 'quote-book' },
          book && coverSrc(book) ? h('img', { src: coverSrc(book), alt: '', class: 'cover' }) : h('span', { class: 'cover blank' }),
          h('div', {}, h('strong', {}, book?.title ?? isbn), book?.author ? h('p', { class: 'muted small' }, book.author) : null)),
        h('ul', { class: 'passages' }, quotes.map((quote) => quoteRow(quote, refresh))));
    }));
  }

  function bookList() {
    const label = t('Search title or author');
    const search = h('input', { type: 'search', placeholder: label, 'aria-label': label,
      autocomplete: 'off', value: history.state?.librarySearch ?? '' });
    const rows = books.map((book) => ({
      row: bookRow(book),
      book,
      tags: book.tags,
      text: [book.title, book.author].join(' ').normalize('NFKC').toLowerCase(),
      isbn: book.isbn13,
    }));
    const empty = h('div', { role: 'status' });
    // Few or none of the owner's books match: offer to add the one they mean.
    const online = catalogResults(() => books, async (hit) => { const b = await addFound(hit); toast(t('Added to your library')); go(`#/library/${b.isbn13}`); });
    const lookOnline = () => online.update(rows.filter((r) => !r.row.hidden).length < 4 ? search.value : '');
    function filter() {
      const query = search.value.normalize('NFKC').trim().toLowerCase();
      const isbn = query.replace(/[\s-]/g, '');
      let found = false;
      for (const item of rows) {
        const matches = item.text.includes(query) || (isbn && item.isbn.includes(isbn));
        item.row.hidden = !matches;
        if (!item.row.hidden) found = true;
      }
      empty.hidden = found;
      paintMeta();
      put(empty, found ? null : books.length ? noMatch(search.value, t('books'), () => { search.value = ''; search.dispatchEvent(new Event('input')); })
        : emptyState(t('No books yet. Scan the barcode on the back of a book to add it.'), t('Scan a book'), () => go('#/'),
          __PUBLIC__ ? h('button', { class: 'link', onclick: (e: Event) => void tryExamples(e.currentTarget as HTMLButtonElement) }, t('Try an example')) : null));
    }
    search.addEventListener('input', () => {
      filter();
      lookOnline();
      history.replaceState({ ...history.state, librarySearch: search.value }, '');
      window.scrollTo(0, 0);
    });
    // The book count and sort control sit under the title.
    const metaLeft = h('span', { class: 'sub' });
    const meta = h('div', { class: 'library-meta' }, metaLeft, sortStretch({
      options: [{ key: 'activity', label: 'Recent' }, { key: 'quoted', label: 'Quotes' }, { key: 'title', label: 'Title' }, { key: 'color', label: 'Color' }],
      value: () => prefs.librarySort,
      pick: (k) => { void pick(k); },
    }));
    function paintMeta() {
      const shown = rows.filter((r) => !r.row.hidden).length;
      metaLeft.replaceChildren(h('b', { class: 'hero-num' }, String(shown)), h('span', { class: 'hero-unit' }, t(shown === 1 ? 'Book' : 'Books')));
    }
    // Latest activity = the newest of: a quote saved from the book, or the book being scanned here.
    const lastUsed = new Map<string, string>();
    const quoteCount = new Map<string, number>();
    for (const p of passages) {
      if (p.savedAt > (lastUsed.get(p.isbn13) ?? '')) lastUsed.set(p.isbn13, p.savedAt);
      quoteCount.set(p.isbn13, (quoteCount.get(p.isbn13) ?? 0) + 1);
    }
    const activity = (r: { book: Book }) => [lastUsed.get(r.book.isbn13) ?? '', r.book.scannedAt].sort().pop()!;
    function applySort() {
      const by = prefs.librarySort;
      const recent = (x: typeof rows[number], y: typeof rows[number]) => activity(y).localeCompare(activity(x));
      // One fixed direction each: newest first, A to Z, most quotes first, light to dark (no readable colour: last).
      const ordered = by === 'title'
        ? [...rows].sort((x, y) => x.book.title.normalize('NFKC').localeCompare(y.book.title.normalize('NFKC'), undefined, { sensitivity: 'base', numeric: true }))
        : by === 'quoted'
          ? [...rows].sort((x, y) => (quoteCount.get(y.book.isbn13) ?? 0) - (quoteCount.get(x.book.isbn13) ?? 0) || recent(x, y))
          : by === 'color'
            ? [...rows].sort((x, y) => compareColour(x.book.color, y.book.color))
            : [...rows].sort(recent);
      list.replaceChildren(...ordered.map((r) => r.row));
    }
    // Cover colours are read once from the cover images and kept on the book.
    async function ensureColours() {
      const todo = rows.filter((r) => !r.book.color && coverSrc(r.book));
      if (!todo.length) return;
      metaLeft.textContent = t('Reading colors…');
      let next = 0;
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (next < todo.length) {
          const r = todo[next++];
          const c = await coverColour(coverSrc(r.book)!);
          if (c) { r.book.color = c; await updateBook(r.book.isbn13, (cur) => ({ ...cur, color: c })); }
        }
      }));
      paintMeta();
    }
    async function pick(sort: 'activity' | 'quoted' | 'title' | 'color') {
      updatePrefs({ librarySort: sort });
      if (sort === 'color') await ensureColours();
      applySort();
      filter();
      window.scrollTo(0, 0);
    }
    const list = h('ul', { class: 'books', 'data-view': 'tiles', 'data-cols': String(prefs.tileCols) }, rows.map(({ row }) => row));
    watchPinch(list);
    applySort();
    filter();
    if (search.value) lookOnline();
    if (prefs.librarySort === 'color') void ensureColours().then(() => { applySort(); filter(); });
    if (books.length && !prefs.holdHintSeen) {
      updatePrefs({ holdHintSeen: true });
      window.setTimeout(() => { if (list.isConnected) toast(t('Press and hold a book for options'), 4200); }, 900);
    }
    return h('div', { class: 'book-list' },
      pinnedHeader(t('Library'), meta),
      h('main', {}, books.some((b) => b.example) ? h('div', { class: 'example-note' },
        h('p', {}, t('Example books included')),
        h('button', { class: 'link', onclick: () => void dropExamples() }, t('Remove examples'))) : null, list, empty, online.box),
      navPill('library'),
      h('div', { class: 'search-dock' }, h('div', { class: 'book-search' }, search)));
  }

  const tabsMain = h('main', { class: 'tabs-list' });
  // Quotes uses the same count and sort rows as Library.
  function quotesTools() {
    const label = t('Search quotes');
    const search = h('input', { type: 'search', placeholder: label, 'aria-label': label, autocomplete: 'off', value: history.state?.quotesSearch ?? '' });
    const quotesCount = h('span', { class: 'sub' });
    const meta = h('div', { class: 'library-meta' }, quotesCount, sortStretch({
      options: [{ key: 'activity', label: 'Recent' }, { key: 'title', label: 'Book' }],
      value: () => prefs.quotesSort,
      pick: (k) => { updatePrefs({ quotesSort: k }); paint(); window.scrollTo(0, 0); },
    }));
    function paint() {
      tabsMain.replaceChildren(savedTabs(search.value, () => { search.value = ''; search.dispatchEvent(new Event('input')); }));
      quotesCount.replaceChildren(h('b', { class: 'hero-num' }, String(shownQuotes)), h('span', { class: 'hero-unit' }, t(shownQuotes === 1 ? 'Quote' : 'Quotes')));
    }
    search.addEventListener('input', () => { paint(); history.replaceState({ ...history.state, quotesSearch: search.value }, ''); });
    paint();
    return [pinnedHeader(t('Quotes'), meta), tabsMain, navPill('tabs'),
      h('div', { class: 'search-dock' }, h('div', { class: 'book-search' }, search))];
  }
  root.replaceChildren(h('div', { class: 'library' },
    view === 'tabs' ? quotesTools() : bookList(),
    actions));
  if (view === 'library' && typeof history.state?.libraryReturnScroll === 'number') {
    const position = history.state.libraryReturnScroll;
    const screen = root.querySelector('.book-list');
    requestAnimationFrame(() => {
      if (!screen?.isConnected || location.hash !== '#/library') return;
      window.scrollTo(0, position);
      const { libraryReturnScroll: _restored, ...state } = history.state ?? {};
      history.replaceState(state, '');
    });
  }
  attachEton(root, view, books, passages);
  repaint = refresh;
  return () => { if (repaint === refresh) repaint = null; };
}

function coverOrBlank(b: Book): HTMLElement {
  const blank = () => h('span', { class: 'cover blank' }, h('b', {}, b.title), ' ', h('i', {}, b.author));
  const src = coverSrc(b);
  if (!src) return blank();
  const img = h('img', { src, alt: '', loading: 'lazy', draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(blank()), { once: true });
  return img;
}

function emptyState(text: string, action: string, run: () => void, more: HTMLElement | null = null) {
  return h('div', { class: 'empty' }, h('p', {}, text), h('button', { onclick: run }, action), more);
}
function noMatch(query: string, what: string, clear: () => void) {
  return emptyState(t('No {what} match “{query}”.', { what, query: query.trim() }), t('Clear search'), clear);
}

async function confirmDeleteBook(isbn: string): Promise<boolean> {
  if (!await confirmDialog({ title: t('Delete this book?'), body: t('The book and its quotes will be deleted from the phone.'), confirmLabel: t('Delete'), danger: true })) return false;
  try {
    const wasSelected = (await currentBook())?.isbn13 === isbn;
    await deleteBook(isbn);
    dismissToast(); // an Undo for one of this book's quotes would leave it without a book
    if (wasSelected) setBook(null);
    return true;
  } catch {
    toast(t('Couldn’t delete this book.'));
    return false;
  }
}

async function bookScreen(root: HTMLElement, isbn: string): Promise<() => void> {
  const b = await getBook(isbn);
  if (!b) { go('#/library', true); return () => {}; }
  const ps = await passagesOf(isbn);
  const viewer = bookModel(b);
  const quotes = h('section', { class: 'book-quotes', 'aria-labelledby': 'book-quotes-title' });
  const search = h('input', { type: 'search', placeholder: t('Search quotes'), 'aria-label': t('Search quotes') }) as HTMLInputElement;
  const nothing = h('div', { role: 'status' });
  const filterNotes = () => {
    const needle = search.value.normalize('NFKC').trim().toLowerCase();
    let found = 0;
    const rows = quotes.querySelectorAll<HTMLElement>('[data-passage]');
    for (const row of rows) { row.hidden = !row.querySelector('blockquote')!.textContent!.normalize('NFKC').toLowerCase().includes(needle); if (!row.hidden) found++; }
    put(nothing, found || !rows.length ? null : noMatch(search.value, t('quotes'), () => { search.value = ''; filterNotes(); }));
  };
  search.addEventListener('input', filterNotes);
  const dock = h('div', { class: 'search-dock' }, h('div', { class: 'book-search' }, search));
  const scanThis = () => { setBook(b); go('#/'); };
  function renderQuotes(passages: Passage[]) {
    quotes.replaceChildren(
      h('h2', { id: 'book-quotes-title' }, t('Quotes'), h('span', { class: 'muted small' }, String(passages.length))),
      passages.length ? h('ul', { class: 'passages' }, passages.map((p) =>
        quoteRow(p, async () => renderQuotes(await passagesOf(isbn)))))
        : emptyState(t('Nothing saved from this book yet.'), t('Scan a page'), scanThis), nothing);
    dock.hidden = passages.length < 4;                 // a few quotes are quicker to read than to search
    if (dock.hidden) search.value = '';
    filterNotes();
  }
  renderQuotes(ps);
  const redraw = () => void passagesOf(isbn).then(renderQuotes);
  const facts = b.example ? [] : [[t('ISBN'), b.isbn13]];
  if (b.publisher) facts.push([t('Publisher'), b.publisher]);
  if (b.pageCount) facts.push([t('Pages'), String(b.pageCount)]);
  if (b.format) facts.push([t('Binding'), b.format === 'hardcover' ? t('Hardcover') : t('Paperback')]);
  const dims = b.dims;
  if (dims && dims.height > 0 && dims.width > 0 && dims.thickness > 0) {
    facts.push([t('Dimensions'), t('{height} × {width} × {thickness} mm', dims)]);
  }
  if (b.tags?.length) facts.push([t('Collections'), b.tags.join(', ')]);
  const editor = bookEditor(b, () => go(location.hash, true));
  const details = h('details', { class: 'book-facts' },
    h('summary', {}, t('Book details')),
    h('dl', {}, facts.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
    b.summary ? h('p', { class: 'book-summary' }, b.summary) : null,
    h('button', { class: 'book-edit-button', onclick: () => showLayer(editor) }, t('Edit details')),
    h('button', { class: 'link danger', onclick: async () => {
      if (await confirmDeleteBook(isbn) && details.isConnected) back('#/library');
    } }, t('Delete book')));
  root.replaceChildren(h('div', { class: 'library book-page' },
    pinnedHeader(t('Book'), undefined,
      h('button', { class: 'round', title: t('Back'), onclick: () => back('#/library') }, icon('back'))),
    h('main', { class: 'book-detail' },
      h('div', { class: 'book-visual' }, viewer.element,
        h('button', { class: 'round book-add-pages', 'aria-label': t('Add pages'), onclick: scanThis }, '+')),
      h('div', { class: 'book-identity' }, h('h1', {}, h('button', { class: 'book-title-toggle', title: t('Book details'), 'aria-expanded': 'false', onclick: (e: Event) => {
        details.open = !details.open;
        (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(details.open));
      } }, b.title)), b.author ? h('p', { class: 'muted' }, b.author) : null),
      details, quotes), editor,
    dock, navPill('library')));
  attachEton(root, 'library', [b], ps);
  window.scrollTo(0, 0);
  repaint = redraw;
  return () => { if (repaint === redraw) repaint = null; viewer.dispose(); };
}

/** One saved quote, the same on the Quotes screen and the book page. A tap (or press and hold) opens its options. */
function quoteRow(p: Passage, refresh: () => void) {
  const row: HTMLElement = h('li', { class: 'book-note', 'data-passage': p.id },
    h('div', { class: 'note-open', role: 'button', tabindex: '0', 'aria-haspopup': 'dialog',
      onclick: () => { if (!getSelection()?.toString()) quoteOptions(p, refresh); },
      oncontextmenu: (e: Event) => { e.preventDefault(); quoteOptions(p, refresh); },
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); quoteOptions(p, refresh); } } },
      h('blockquote', {}, p.quote),
      h('div', { class: 'note-page' },
        p.colour ? h('span', { class: 'swatch', style: `background:${p.colour.hex}` }) : null,
        p.page !== null ? t('Page {p}', { p: String(p.page) }) : p.example ?? t('No page number'),
        p.favorite ? h('span', { class: 'note-heart', role: 'img', 'aria-label': t('Favorite') }, '♥') : null,
        __PUBLIC__ || p.exported ? null : h('span', { class: 'badge' }, t('new')))));
  return row;
}

async function rewrite(current: Passage, quote: string, page: Passage['page']) {
  savedIdChanged(current.id, await changePassage(current, quote, page), page);
}

function quoteOptions(p: Passage, refresh: () => void) {
  if (document.querySelector('.note-actions[open]')) return;
  const dialog = h('dialog', { class: 'book-actions note-actions', 'aria-label': t('Quote options') });
  const edit = h('button', { onclick: () => {
    dialog.close();
    const form = h('dialog', { class: 'book-actions note-editor', 'aria-label': t('Edit quote') });
    const input = h('textarea', { 'aria-label': t('Quote text') }) as HTMLTextAreaElement;
    input.value = p.quote;
    const page = h('input', { inputMode: 'text', autocapitalize: 'off', maxLength: 7, value: p.page === null ? '' : String(p.page), placeholder: t('None') }) as HTMLInputElement;
    const error = h('p', { role: 'alert', class: 'warn' });
    const photo = quotePhoto(p);
    form.append(h('h2', { tabindex: '-1', autofocus: true }, t('Edit quote')), photo.element, input, h('label', { class: 'note-page-field' }, t('Page'), page), error,
      h('div', { class: 'row end' }, h('button', { onclick: () => form.close() }, t('Cancel')),
        h('button', { class: 'primary', onclick: async () => { const current = await getPassage(p.id); if (!current || !input.value.trim()) { error.textContent = t('The quote can’t be empty.'); return; } await rewrite(current, input.value.trim(), parsePage(page.value)); form.close(); refresh(); } }, t('Save'))));
    form.addEventListener('close', () => { photo.dispose(); form.remove(); }); document.body.append(form); showLayer(form);
  } }, t('Edit'));
  const favorite = h('button', { onclick: async () => { const current = await getPassage(p.id); if (current) await savePassage({ ...current, favorite: !current.favorite }); dialog.close(); refresh(); } }, t(p.favorite ? 'Remove favorite' : 'Favorite'));
  const remove = h('button', { class: 'danger', onclick: async () => { dialog.close(); await deleteQuote(p.id); } }, t('Delete'));
  dialog.append(edit, favorite, remove);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog); showLayer(dialog);
  // It opens over the quote it belongs to, kept on screen.
  const card = document.querySelector(`[data-passage="${CSS.escape(p.id)}"]`)?.getBoundingClientRect();
  if (card) {
    dialog.style.top = Math.max(12, Math.min(card.top + 8, innerHeight - dialog.offsetHeight - 24)) + 'px';
    dialog.style.right = innerWidth - card.right + 8 + 'px';
  }
}

// Pinch the tile grid to change how many books fit across: out = more (smaller), in = fewer (bigger).
const columnSteps = [2, 3, 4, 5, 6] as const;
function watchPinch(list: HTMLElement) {
  const fingers = new Map<number, { x: number; y: number }>();
  let from = 0;
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  list.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { pinching = true; from = gap(); }
  });
  list.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size !== 2 || list.dataset.view !== 'tiles' || !from) return;
    const ratio = gap() / from;
    const i = columnSteps.indexOf(prefs.tileCols);
    const next = ratio > 1.3 ? i - 1 : ratio < 0.77 ? i + 1 : i;
    if (next === i || next < 0 || next >= columnSteps.length) return;
    from = gap();
    updatePrefs({ tileCols: columnSteps[next] });
    list.dataset.cols = String(columnSteps[next]);
    navigator.vibrate?.(10);
    window.dispatchEvent(new CustomEvent('tile-scale', { detail: next < i ? 'bigger' : 'smaller' }));
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinching) ignoreClicksUntil = Date.now() + 350;
    if (fingers.size < 2) from = 0;
    if (fingers.size === 0) pinching = false;
  };
  list.addEventListener('pointerup', lift);
  list.addEventListener('pointercancel', lift);
}


/** Average colour of a cover image as #rrggbb (undefined if the image can't be read). */
function coverColour(src: string): Promise<string | undefined> {
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const x = c.getContext('2d')!;
        x.drawImage(img, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4;
        done('#' + [r / n, g / n, b / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
      } catch { done(undefined); }
    };
    img.onerror = () => done(undefined);
    img.src = src;
  });
}

/** Color order: whites and light greys first, then the rainbow (red to violet, dark to light inside a hue), then dark greys down to black, then books with no color. */
function compareColour(a?: string, b?: string) {
  const key = (hex?: string): [number, number, number] => {
    if (!hex) return [3, 0, 0];
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, bl), min = Math.min(r, g, bl), l = (max + min) / 2, d = max - min;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (sat < 0.14 || l < 0.1 || l > 0.93) return [l >= 0.5 ? 0 : 2, -l, 0];
    const h = max === r ? ((g - bl) / d + 6) % 6 : max === g ? (bl - r) / d + 2 : (r - g) / d + 4;
    return [1, Math.round(h * 10) / 10, l];
  };
  const [x, y] = [key(a), key(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
