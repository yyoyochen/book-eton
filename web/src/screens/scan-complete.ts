// After the last photo: what was just saved, and the way back to reading.
import { getBook, getPassage } from '../db';
import { reviewSaved } from '../review-session';
import { go } from '../state';
import { h } from '../ui';
import { t } from '../i18n';

export async function scanCompleteScreen(root: HTMLElement): Promise<() => void> {
  const passages = (await Promise.all(reviewSaved.ids().map((id) => getPassage(id)))).filter((p) => p != null);
  const isbns = [...new Set(passages.map((p) => p.isbn13))];
  const books = new Map(await Promise.all(isbns.map(async (isbn) => [isbn, await getBook(isbn)] as const)));
  const n = passages.length;
  const leave = (hash: string) => { go(hash, true); };
  root.replaceChildren(h('div', { class: 'review page-review complete' },
    h('main', { class: 'complete-body' },
      h('h1', {}, n === 0 ? t('Nothing saved this time') : n === 1 ? t('1 quote saved') : t('{n} quotes saved', { n })),
      n === 0 ? h('p', { class: 'muted' }, t('Photograph another page, or go back to your books.')) : null,
      isbns.map((isbn) => h('section', {},
        h('h2', {}, books.get(isbn)?.title ?? ''),
        h('ul', { class: 'complete-list' }, passages.filter((p) => p.isbn13 === isbn).map((p) =>
          h('li', { style: `--flag:${p.colour?.hex ?? '#2f6fed'}` },
            h('p', { class: 'complete-quote' }, p.quote),
            h('span', { class: 'muted' }, p.page !== null ? t('Page {p}', { p: String(p.page) }) : t('No page number')))))))),
    h('footer', { class: 'review-actions' }, h('div', { class: 'review-buttons' },
      h('button', { class: 'review-second', onclick: () => leave(n ? '#/quotes' : '#/library') }, n ? t('See all quotes') : t('Library')),
      h('button', { class: 'primary review-main', onclick: () => leave('#/') }, t('Keep scanning'))))));
  return () => reviewSaved.clear();
}
