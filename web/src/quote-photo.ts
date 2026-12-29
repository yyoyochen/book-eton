// The page photo a quote came from, to check the text against. Drag and pinch to look around.
import { h, toImageData } from './ui';
import { t } from './i18n';
import { getBook, getPassage, getPhoto, savePassage, type Passage } from './db';
import { macOcr } from './ocr';
import type { Line } from './passage';
import { photoView } from './photo-view';

type Box = [number, number, number, number];
const wordsIn = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Where a quote sits on its page: the run of lines made of its words. Quotes saved before 2026-12-29 did not keep it. */
export function spotOf(lines: Line[], quote: string): Box | null {
  const want = new Set(wordsIn(quote)), joined = ` ${wordsIn(quote).join(' ')} `;
  const hits = lines.filter((l) => {
    const ws = wordsIn(l.text);
    if (ws.length < 3) return joined.includes(` ${ws.join(' ')} `) && ws.join('').length > 4;
    // three words in a row from the quote, and at least a third of the line
    const run = ws.some((_, i) => i + 3 <= ws.length && joined.includes(` ${ws.slice(i, i + 3).join(' ')} `));
    return run && ws.filter((w) => want.has(w)).length / ws.length > 0.3;
  });
  if (!hits.length) return null;
  const col = hits.sort((a, b) => (b.box[2] - b.box[0]) - (a.box[2] - a.box[0]))[0];
  const near = hits.filter((l) => l.box[0] < col.box[2] && l.box[2] > col.box[0]);
  return [Math.min(...near.map((l) => l.box[0])), Math.min(...near.map((l) => l.box[1])), Math.max(...near.map((l) => l.box[2])), Math.max(...near.map((l) => l.box[3]))];
}

export function quotePhoto(p: Passage) {
  const img = h('img', { alt: t('Photo of the page'), draggable: 'false' }) as HTMLImageElement;
  const element = h('div', { class: 'quote-photo', hidden: true }, img);
  let url = '', gone = false;
  const view = photoView(element, img, { ratio: () => img.naturalHeight / Math.max(1, img.naturalWidth) });
  const resized = new ResizeObserver(() => { if (view.byHand || !spot) view.settle(); else view.focus(spot); });
  let spot = p.spot ?? null;
  void (async () => {
    const photo = await getPhoto(p.photoId);
    if (!photo || gone) return;
    url = URL.createObjectURL(photo.blob);
    img.src = url;
    await img.decode();
    if (gone) return;
    element.hidden = false;
    resized.observe(element);
    if (spot) view.focus(spot); else view.set(0, 0, 1);
    if (spot) return;
    const lines = await macOcr((await getBook(p.isbn13))?.lang ?? 'eng')(await toImageData(photo.blob) as Parameters<ReturnType<typeof macOcr>>[0]);
    spot = spotOf(lines, p.quote);
    if (!spot) return;
    if (gone) return;
    const current = await getPassage(p.id);
    if (current) await savePassage({ ...current, spot });
    if (!gone && !view.byHand) view.focus(spot, true);
  })().catch(() => { /* no photo to show; the text can still be edited */ });
  return { element, dispose() { gone = true; resized.disconnect(); if (url) URL.revokeObjectURL(url); } };
}
