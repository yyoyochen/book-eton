// Photos waiting for review, grouped by book. A tap opens one; the button at the bottom starts at the first.
import { getBook, getPassage } from '../db';
import { go, setPendingPhoto } from '../state';
import { nextScan, queuedScans, getQueuedScan, removeQueuedScan, activeScanId, setActiveScanId, type ScanSummary } from '../scan-queue';
import { peekScan } from '../scan-processing';
import { reviewDrafts } from '../review-session';
import { h } from '../ui';
import { confirmDialog } from '../dialog';
import { icon } from '../icons';
import { t } from '../i18n';

export async function scanQueueScreen(root: HTMLElement): Promise<() => void> {
  let scans = await queuedScans();
  if (!scans.length) { go('#/', true); return () => {}; }
  const list = h('main', { class: 'queue-body' });
  const count = h('span', { class: 'muted' });
  const start = h('button', { class: 'primary review-main', onclick: () => void begin() });
  root.replaceChildren(h('div', { class: 'review page-review' },
    h('header', { class: 'bar' },
      h('button', { class: 'round', 'aria-label': t('Back to the camera'), onclick: () => go('#/') }, icon('back')),
      h('div', { class: 'bar-title' }, h('h1', {}, t('Photos to review')), count),
      h('span', { class: 'bar-balance' })),
    list, h('footer', { class: 'review-actions' }, h('div', { class: 'review-buttons' }, start))));

  async function begin() {
    if (!scans.length) { go('#/', true); return; }
    const first = await nextScan();
    if (first) await open(first.scan);
  }
  let opening = false;
  async function open(scan: ScanSummary) {
    if (opening) return;
    opening = true;
    try {
    const [book, full] = await Promise.all([getBook(scan.isbn13), getQueuedScan(scan.id)]);
    if (!book || !full) { await render(); return; }
    setActiveScanId(scan.id); setPendingPhoto(full.photo, full.capture); go('#/page');
    } finally { opening = false; }
  }

  /** How far a photo that was left halfway had got. */
  async function progress(scan: ScanSummary) {
    const draft = reviewDrafts.get(scan.id), cards = draft?.cards ?? [];
    const quotes = await Promise.all(cards.map((c) => c.savedId ? getPassage(c.savedId) : undefined));
    return { saved: quotes.filter((q) => q && q.photoId === draft!.photoId).length, all: cards.length };   // some may be deleted since
  }

  function tile(scan: ScanSummary, n: number, title: string | undefined, { saved, all }: { saved: number; all: number }) {
    const status = h('span', { class: 'queue-status' });
    const say = (text: string) => { status.textContent = text; };
    if (saved) say(t('{n} of {all} saved', { n: saved, all }));
    else if (scan.soft) say(t('Looks blurry'));
    const read = title && !saved ? peekScan(scan.id) : undefined;
    if (read) {
      if (!scan.soft) say(t('Reading…'));
      read.then((res) => { if (!scan.soft) say(!res.targets.length ? t('No tabs found') : res.targets.length === 1 ? t('1 tab') : t('{n} tabs', { n: res.targets.length })); },
        () => say(t('Couldn’t read')));
    }
    return h('li', { class: 'queue-tile' },
      h('button', { class: 'queue-photo', disabled: !title, 'aria-label': t('Review photo {n}', { n }), onclick: () => void open(scan) },
        h('img', { src: scan.thumbnail, alt: '' })),
      h('div', { class: 'queue-caption' }, status,
        h('button', { class: 'round queue-remove', 'aria-label': t('Remove photo {n}', { n }), onclick: async () => {
          if (!await confirmDialog({ title: t('Remove this photo?'), body: t('Tabs you haven’t saved will be lost.'), confirmLabel: t('Remove'), danger: true })) return;
          await removeQueuedScan(scan.id);
          if (activeScanId === scan.id) { setActiveScanId(null); setPendingPhoto(null); }
          await render();
        } }, icon('close'))));
  }

  async function render() {
    scans = await queuedScans();
    count.textContent = scans.length === 1 ? t('1 photo') : t('{n} photos', { n: scans.length });
    count.hidden = !scans.length;
    const done = await Promise.all(scans.map(progress));
    start.disabled = scans.length > 0 && !await nextScan();
    start.textContent = scans.length ? done.some((d) => d.saved) ? t('Continue review') : t('Start review') : t('Take a photo');
    if (!scans.length) {
      list.replaceChildren(h('p', { class: 'queue-none' }, t('No photos waiting. Photograph a page with your tabs on it and it shows up here.')));
      return;
    }
    const groups = new Map<string, ScanSummary[]>();
    for (const scan of scans) groups.set(scan.isbn13, [...groups.get(scan.isbn13) ?? [], scan]);
    let n = 0;
    const sections: HTMLElement[] = [];
    for (const [isbn, group] of groups) {
      const title = (await getBook(isbn))?.title;
      sections.push(h('section', {}, h('h2', {}, title ?? t('Book {isbn} was deleted', { isbn })),
        h('ul', { class: 'queue-grid' }, group.map((scan) => tile(scan, ++n, title, done[scans.indexOf(scan)])))));
    }
    list.replaceChildren(...sections);
  }
  await render();
  return () => {};
}
