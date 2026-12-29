// A frozen page: each flag's proposed passage, adjustable, saved on a tap.
import { dismissToast, h, jpeg, toast, uid } from '../ui';
import { openLayer } from '../layers';
import { photoView } from '../photo-view';
import { confirmDialog } from '../dialog';
import { icon } from '../icons';
import { t } from '../i18n';
import { back, currentBook, go, pendingCapture, pendingPhoto, setPendingPhoto } from '../state';
import { processPage, type PageResult } from '../pipeline';
import { browserDigits, hybridOcr, macOcr, readerUsed, resetReaderUsed } from '../ocr';
import { parsePage, type PageNo } from '../pagenum';
import { CJK, column, keepsHyphen, spanConfidence, spanText, tokens, wordsOf, propose, type Pos } from '../passage';
import { autoSync } from '../sync';
import { scheduleScan } from '../scan-scheduler';
import { addDuration, saveScanMetrics, type ScanMetrics } from '../scan-metrics';
import { activeScanId, getQueuedScan, nextScan, removeQueuedScan, scanBook, setActiveScanId, setRetakeScanId } from '../scan-queue';
import { peekScan, readScan } from '../scan-processing';
import { reviewDrafts, reviewSaved, savedIdChanged, type ReviewDraft } from '../review-session';
import { findSimilarPassage } from '../duplicate-passage';
import { mergeSelectedLines } from '../selection-ocr';
import { crop, flatten, maxChannel, resizeTo } from '../vision/image';
import { changePassage, deletePassage, getPassage, getPhoto, newPassageId, passagesOf, putPhoto, savePassage, type Book } from '../db';

interface Card {
  n: number;
  hex: string;
  name: string;
  kind: 'arrow-overlay' | 'rect-overlay' | 'tapped';
  lineIdx: number | null;
  col: number[];
  start: Pos | null;
  end: Pos | null;
  proposed: [Pos, Pos] | null;
  edited: string | null;
  savedId: string | null;
  skipped: boolean;
  touched: boolean;            // the owner moved an end or edited: worth a warning before leaving
  page: PageNo | null;         // the page its text block is on (a spread has two)
}

const TAPPED = '#2f6fed';
const SHOWN_H = 2000;          // sharp enough to zoom in on a phone
type LineBox = [number, number, number, number];

export async function reviewScreen(root: HTMLElement, readSample?: () => Promise<PageResult>): Promise<() => void> {
  // A waiting photo knows its own book; the camera may be on another one by now.
  const book = activeScanId ? await scanBook(activeScanId) : await currentBook();
  const photo = pendingPhoto;
  const capture = pendingCapture;
  const queuedId = activeScanId;
  if (!book || !photo) { go('#/', true); return () => {}; }

  const here = () => root.contains(body);
  async function nextPhoto() {
    dismissToast();
    if (!queuedId) { setPendingPhoto(null); back('#/'); return; }
    const next = await nextScan(queuedId);
    const full = next && await getQueuedScan(next.scan.id);
    photoGone = true;
    await removeQueuedScan(queuedId);
    if (!here()) return;                                // the owner has already gone elsewhere
    if (next && full) {
      setActiveScanId(full.id); setPendingPhoto(full.photo, full.capture); go('#/page', true); return;
    }
    setActiveScanId(null); setPendingPhoto(null); go('#/scan-complete', true);
  }
  // Everything done to this photo's quotes. It outlives the screen, so leaving and coming back loses nothing.
  const kept = queuedId ? reviewDrafts.get<Card>(queuedId) : undefined;
  const draft: ReviewDraft<Card> = kept ?? { cards: [], photoId: null, photoPage: null, pages: [], at: 0, lines: [] };
  let photoGone = false;
  const cards = draft.cards;
  const keepDraft = () => { if (queuedId && reviewDrafts.get(queuedId) === draft) reviewDrafts.keep(queuedId, draft); };
  let active: Card | null = null;
  let mode: 'reading' | 'quote' | 'page' = 'reading';
  let editing = false;
  let isLast = true;                                  // no other photo is waiting
  const left = () => cards.filter((c) => !c.savedId && !c.skipped);
  const unsavedWork = () => left().some((c) => c.touched);

  async function deletePhoto() {
    if (!await confirmDialog({ title: t('Delete this photo from review?'), body: t('Saved quotes will be kept.'), confirmLabel: t('Delete'), danger: true })) return;
    await nextPhoto();
  }
  async function retakePhoto() {
    if (unsavedWork() && !await confirmDialog({ title: t('Retake this photo?'), body: t('Unsaved edits will be lost; saved quotes will be kept.'), confirmLabel: t('Retake'), danger: true })) return;
    if (queuedId) { setRetakeScanId(queuedId); go('#/retake', true); }
    else { setPendingPhoto(null); go('#/'); }
  }
  function leave() {
    if (mode === 'page' && active) { show('quote'); return; }
    back(queuedId ? '#/scan-queue' : '#/');
  }

  // ---- the frame: photo on top, the quote under it, one set of actions at the bottom
  const steps: Record<string, string> = { flags: t('Finding tabs…'), ocr: t('Reading text…'), page: t('Reading the page number…'), load: t('Loading the text reader (first time only)…') };
  const progress = h('p', { class: 'progress', role: 'status' }, t('Reading the page…'));
  const pageInput = h('input', { class: 'page-input', inputMode: 'text', autocapitalize: 'off', placeholder: t('add'), maxLength: 7, 'aria-label': t('Page') }) as HTMLInputElement;
  const pic = h('canvas', { class: 'page-pic', role: 'img', 'aria-label': t('Photo of the page') });
  const wholeBtn = h('button', { class: 'whole-page', hidden: true, onclick: () => show('page') }, t('Whole page'));
  const picWrap = h('div', { class: 'pic-wrap' }, pic, wholeBtn);
  const quoteBox = h('div', { class: 'quote-scroll', tabindex: '0', role: 'region', 'aria-label': t('Quote') }, h('div', { class: 'reading' }, h('div', { class: 'spinner' }), progress));
  const rail = h('nav', { class: 'flag-rail', 'aria-label': t('Tabs on this page'), hidden: true });
  const hint = h('p', { class: 'review-hint' });
  const removeBtn = h('button', { class: 'review-remove', hidden: true, onclick: () => removeActive() }, t('Remove'));
  const second = h('button', { class: 'review-second' });
  const main = h('button', { class: 'primary review-main' });
  const actions = h('footer', { class: 'review-actions', hidden: true }, hint, h('div', { class: 'review-buttons' }, removeBtn, second, main));
  const spoken = h('p', { class: 'sr-only', role: 'status' });
  const menu = h('div', { class: 'review-menu', id: 'review-menu', popover: 'auto' });
  const menuBtn = h('button', { class: 'round', 'aria-label': t('More'), popovertarget: 'review-menu' }, icon('more'));
  const body = h('main', { class: 'page-body' }, picWrap, h('div', { class: 'quote-area' }, quoteBox, rail));
  const screen = h('div', { class: 'review page-review', 'data-mode': mode },
    h('header', { class: 'bar' },
      h('button', { class: 'round', 'aria-label': t('Back'), onclick: leave }, icon('back')),
      h('div', { class: 'bar-title' }, h('h1', {}, book.title), h('label', { class: 'page-field' }, t('Page'), pageInput)),
      menuBtn),
    body, actions, menu, spoken);
  root.replaceChildren(screen);

  const menuItem = (label: string, run: () => void, danger = false) =>
    h('button', { class: danger ? 'danger' : '', onclick: () => { menu.hidePopover(); run(); } }, label);
  function renderMenu() {
    menu.replaceChildren(
      menuItem(t('Retake photo'), () => void retakePhoto()),
      ...(queuedId ? [menuItem(t('Delete photo'), () => void deletePhoto(), true)] : []));
  }
  let closeMenu = () => {};
  menu.addEventListener('toggle', (e) => {
    closeMenu();
    closeMenu = (e as ToggleEvent).newState === 'open' ? openLayer(() => menu.hidePopover()) : () => {};
  });
  renderMenu();

  let path: [number, number][] = [];                   // being drawn on the whole page
  // The photo shows at once, whole, while it is being read.
  const base = document.createElement('canvas');
  function setBase(image: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number; channels: number }) {
    const im = image.height > SHOWN_H ? resizeTo(image as Parameters<typeof resizeTo>[0], SHOWN_H) : image;
    base.width = im.width; base.height = im.height;
    base.getContext('2d')!.putImageData(new ImageData(im.data as Uint8ClampedArray<ArrayBuffer>, im.width, im.height), 0, 0);
  }
  setBase(photo as Parameters<typeof setBase>[0]);
  pic.width = base.width; pic.height = base.height;
  pic.getContext('2d')!.drawImage(base, 0, 0);
  const view = photoView(picWrap, pic, { ratio: () => base.height / base.width,
    drag: () => mode !== 'page',                       // there one finger draws; two still move and zoom
    onPinch: () => { if (path.length) { path = []; paintPic(); } } });
  const resized = new ResizeObserver(() => { if (view.byHand) view.settle(); else place(false); });
  resized.observe(picWrap);

  /** Fit the whole page, or come in close on the quote being checked. */
  function place(glide = true) {
    const W = picWrap.clientWidth, H = picWrap.clientHeight;
    if (!W || !H) return;
    if (mode === 'quote' && active?.start) view.focus(quoteBounds(active), glide);
    else { const scale = Math.min(1, H / (W * base.height / base.width)); view.set((W - W * scale) / 2, 0, scale, glide); }
  }

  let res: PageResult;
  const started = performance.now();
  const metrics: ScanMetrics = { stages: {}, outcome: 'failed', totalMs: 0, reader: 'none', orientationAttempts: 0, captureMs: capture?.captureMs };
  const record = (stage: Parameters<typeof addDuration>[1], ms: number) => addDuration(metrics.stages, stage, ms);
  try {
    await new Promise((r) => setTimeout(r, 30));       // let the spinner paint
    if (!queuedId) resetReaderUsed();
    res = readSample ? await readSample()
      : queuedId ? await readScan(queuedId, photo, book.lang, capture ?? undefined)
      : await scheduleScan(async () => {
        if (!root.contains(body)) throw new Error('Scan review closed');
        return processPage(photo, hybridOcr(book.lang, () => (progress.textContent = steps.load), record), (s) => (progress.textContent = steps[s] ?? s), browserDigits(), { wholeRead: macOcr(book.lang), recordStage: record, onOrientation: () => metrics.orientationAttempts++ });
      });
    metrics.outcome = 'ok';
  } catch (e) {
    console.error(e);
    if (!root.contains(body)) { resized.disconnect(); return () => {}; }
    quoteBox.replaceChildren(h('p', { class: 'quote-empty' }, t('Couldn’t read this photo. Take it again with the page flat and in good light.')));
    actions.hidden = false; hint.hidden = true;
    second.textContent = queuedId ? t('Delete photo') : t('Back'); second.onclick = () => void (queuedId ? deletePhoto() : nextPhoto());
    main.textContent = t('Retake photo'); main.onclick = () => void retakePhoto();
    return () => resized.disconnect();
  } finally {
    if (!readSample && !queuedId) {
      metrics.totalMs = Math.round(performance.now() - started);
      metrics.reader = readerUsed.mac && readerUsed.browser ? 'mixed' : readerUsed.mac ? 'mac' : readerUsed.browser ? 'browser' : 'none';
      saveScanMetrics(metrics);
    }
  }
  if (!root.contains(body)) { resized.disconnect(); return () => {}; }

  const owned = res.targets.length;
  if (!here() || photoGone) { resized.disconnect(); return () => {}; }
  if (kept) {
    // Quotes are positions in the text as it was read then, lines read by drawing included. Another reading
    // (the Mac away, a new app version) would move them, so the photo keeps the one it started with.
    res = { ...res, lines: draft.lines };
    for (const c of cards) {
      const saved = c.savedId ? await getPassage(c.savedId) : undefined;
      if (saved?.photoId !== draft.photoId) c.savedId = null;   // deleted on the Quotes screen since
    }
  } else {
    draft.photoPage = res.page;
    draft.pages = [...res.pages];
    draft.lines = [...res.lines];
    res = { ...res, lines: draft.lines };
    cards.push(...res.targets.map((tg, i): Card => ({
      n: i + 1, hex: tg.colour.hex, name: tg.colour.name,
      kind: tg.flag.shape === 'arrow' ? 'arrow-overlay' : 'rect-overlay',
      lineIdx: tg.lineIdx,
      col: tg.proposal?.column ?? [],
      start: tg.proposal?.start ?? null, end: tg.proposal?.end ?? null,
      proposed: tg.proposal ? [tg.proposal.start, tg.proposal.end] : null,
      edited: null, savedId: null, skipped: false, touched: false, page: tg.page ?? res.page,
    })));
    if (queuedId) reviewDrafts.keep(queuedId, draft);
  }
  if (!here()) { resized.disconnect(); return () => {}; }
  setBase(res.upright as Parameters<typeof setBase>[0]);

  // ---- which words are in a quote
  const order = (c: Card) => tokens(res.lines, c.col);
  const find = (toks: ReturnType<typeof tokens>, p: Pos) => toks.findIndex((x) => x.li === p[0] && x.wi === p[1]);
  function range(c: Card): [ReturnType<typeof tokens>, number, number] {
    const toks = order(c), a = find(toks, c.start!), b = find(toks, c.end!);
    return [toks, Math.min(a, b), Math.max(a, b)];
  }
  /** Boxes to tint, each reaching the next word so the marker stroke has no gaps. */
  function strokes(c: Card): LineBox[] {
    const [toks, a, b] = range(c), out: LineBox[] = [];
    for (let k = Math.max(0, a); k <= b; k++) {
      const box = res.lines[toks[k].li].words?.[toks[k].wi]?.box;
      if (!box) { if (!out.length || toks[k - 1]?.li !== toks[k].li) out.push([...res.lines[toks[k].li].box]); continue; }
      const next = k < b && toks[k + 1].li === toks[k].li ? res.lines[toks[k].li].words?.[toks[k + 1].wi]?.box : undefined;
      out.push([box[0], box[1], next ? Math.max(box[2], next[0]) : box[2], box[3]]);
    }
    return out;
  }
  /** The quote's text column and its flag, as fractions of the photo. */
  function quoteBounds(c: Card): LineBox {
    const boxes = strokes(c), rows = [...new Set(range(c)[0].map((k) => k.li))].map((li) => res.lines[li].box);
    const flag = res.targets[c.n - 1]?.flag;
    const xs = boxes.map((q) => q[1]), ys = boxes.map((q) => q[3]);
    const near = rows.filter((r) => r[3] > Math.min(...xs) - .03 && r[1] < Math.max(...ys) + .03);
    return [Math.min(...near.map((r) => r[0])), Math.min(...xs), Math.max(...near.map((r) => r[2]), c.kind !== 'tapped' && flag ? flag.tip[0] : 0), Math.max(...ys)];
  }

  function paintPic() {
    pic.width = base.width; pic.height = base.height;
    const g = pic.getContext('2d')!, W = pic.width, H = pic.height;
    g.drawImage(base, 0, 0);
    g.globalCompositeOperation = 'multiply';
    for (const c of cards) {
      if (c.skipped || !c.start || !c.end) continue;
      g.fillStyle = c.hex; g.globalAlpha = c === active || mode === 'page' ? .6 : .22;
      g.beginPath();                                   // one path: overlaps don't darken
      for (const q of strokes(c)) g.rect(q[0] * W - 3, q[1] * H - 2, (q[2] - q[0]) * W + 6, (q[3] - q[1]) * H + 4);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }

  // tap a line on the photo: a flag the detector missed, or a page with none
  function tapPhoto(e: PointerEvent) {
    const r = pic.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    let best = -1, bd = Infinity;
    res.lines.forEach((ln, i) => {
      if (fx < ln.box[0] - 0.03 || fx > ln.box[2] + 0.03) return;
      const d = fy < ln.box[1] ? ln.box[1] - fy : fy > ln.box[3] ? fy - ln.box[3] : 0;
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0 || bd > 0.02) return;
    const there = cards.find((c) => !c.skipped && c.start && range(c)[0].slice(range(c)[1], range(c)[2] + 1).some((k) => k.li === best));
    if (there) { open(there); return; }
    const missing = cards.find((c) => c.lineIdx === null && !c.savedId && !c.skipped);
    const p = propose(res.lines, best);
    if (!p) return;
    const target: Card = missing ?? {
      n: cards.length + 1, hex: TAPPED, name: 'tapped', kind: 'tapped', lineIdx: null, col: [],
      start: null, end: null, proposed: null, edited: null, savedId: null, skipped: false, touched: false, page: null,
    };
    const blk = res.lines[best].block;
    Object.assign(target, { lineIdx: best, col: p.column, start: p.start, end: p.end, proposed: [p.start, p.end], touched: true,
      page: (blk !== undefined ? draft.pages[blk] : null) ?? draft.photoPage });
    if (!missing) cards.push(target);
    open(target);
  }

  // A drag selects the words in its bounding area; circling and marking several
  // lines both work with the same gesture. A tap retains the line proposal.
  const point = (e: PointerEvent): [number, number] => {
    const r = pic.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  pic.addEventListener('pointerdown', (e) => { if (mode === 'reading' || view.fingers) return; path = [point(e)]; pic.setPointerCapture(e.pointerId); });
  pic.addEventListener('pointermove', (e) => {
    if (!path.length || mode !== 'page') return;
    path.push(point(e)); paintPic();
    const g = pic.getContext('2d')!; g.strokeStyle = TAPPED; g.lineWidth = pic.width / 200; g.lineCap = g.lineJoin = 'round'; g.beginPath();
    path.forEach(([x, y], i) => i ? g.lineTo(x * pic.width, y * pic.height) : g.moveTo(x * pic.width, y * pic.height)); g.stroke();
  });
  pic.addEventListener('pointercancel', () => { path = []; paintPic(); });
  let readingSelection = false;
  pic.addEventListener('pointerup', async (e) => {
    if (!path.length) return;
    if (mode === 'quote') { path = []; if (!view.moving) show('page'); return; }
    path.push(point(e));
    const xs = path.map(p => p[0]), ys = path.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    path = []; paintPic();
    if (Math.hypot((x1 - x0) * pic.clientWidth, (y1 - y0) * pic.clientHeight) < 12) { tapPhoto(e); return; }
    if (readingSelection) return;
    readingSelection = true;
    hint.textContent = t('Reading the selected text…');
    try {
      // The initial read masks everything outside its estimated text block.
      // Reread the drawn area unmasked so missed lines can be recovered.
      const image = res.upright;
      const left = Math.max(0, Math.floor((x0 - .025) * image.width));
      const top = Math.max(0, Math.floor((y0 - .025) * image.height));
      const right = Math.min(image.width, Math.ceil((x1 + .025) * image.width));
      const bottom = Math.min(image.height, Math.ceil((y1 + .025) * image.height));
      const part = crop(image, left, top, right, bottom);
      const fresh = await scheduleScan(() => hybridOcr(book!.lang)(flatten(maxChannel(part))));
      if (!root.contains(body)) return;
      const mapped = fresh.map(line => {
        const fx = (x: number) => (left + x * part.width) / image.width;
        const fy = (y: number) => (top + y * part.height) / image.height;
        return { ...line, box: [fx(line.box[0]), fy(line.box[1]), fx(line.box[2]), fy(line.box[3])] as LineBox,
          first: line.first ? [fx(line.first[0]), fy(line.first[1])] as [number, number] : undefined,
          words: line.words?.map(word => ({ ...word, box: [fx(word.box[0]), fy(word.box[1]), fx(word.box[2]), fy(word.box[3])] as LineBox })) };
      });
      const nearby = res.lines.find(line => line.box[2] >= x0 && line.box[0] <= x1 && line.box[3] >= y0 && line.box[1] <= y1);
      mergeSelectedLines(res.lines, mapped, nearby?.block);
    } catch (error) {
      console.error('Could not reread the selection', error);
    } finally {
      readingSelection = false;
      renderActions();
    }
    if (!root.contains(body)) return;
    const hits: Pos[] = [];
    res.lines.forEach((line, li) => {
      const boxes = line.words?.map(w => w.box) ?? wordsOf(line).map(() => line.box);
      boxes.forEach((b, wi) => { if (b[2] >= x0 - .01 && b[0] <= x1 + .01 && b[3] >= y0 - .01 && b[1] <= y1 + .01) hits.push([li, wi]); });
    });
    if (!hits.length) return;
    const col = column(res.lines, hits[0][0]);
    const selected = hits.filter(([li]) => col.includes(li));
    const toks = tokens(res.lines, col);
    selected.sort((a, b) => toks.findIndex(t => t.li === a[0] && t.wi === a[1]) - toks.findIndex(t => t.li === b[0] && t.wi === b[1]));
    if (!selected.length) return;
    const first = selected[0], last = selected[selected.length - 1];
    const missing = cards.find(c => c.lineIdx === null && !c.savedId && !c.skipped);
    const target: Card = missing ?? { n: cards.length + 1, hex: TAPPED, name: 'tapped', kind: 'tapped', lineIdx: first[0], col,
      start: first, end: last, proposed: [first, last], edited: null, savedId: null, skipped: false, touched: true,
      page: (res.lines[first[0]].block !== undefined ? draft.pages[res.lines[first[0]].block!] : null) ?? draft.photoPage };
    Object.assign(target, { lineIdx: first[0], col, start: first, end: last, proposed: [first, last], touched: true, page: (res.lines[first[0]].block !== undefined ? draft.pages[res.lines[first[0]].block!] : null) ?? draft.photoPage });
    if (!missing) cards.push(target);
    if (mode === 'page') open(target); else { paintPic(); renderRail(); }   // busy with another quote by now
  });

  // ---- one quote at a time
  let closeWhole: (() => void) | null = null;
  function open(c: Card) {
    const moved = active !== c;
    active = c; c.skipped = false; editing = false;
    draft.at = cards.indexOf(c);
    show('quote');
    if (!moved) return;
    toQuote();
    // The first time, the reading font arrives after the text and makes it longer.
    const font = '400 19px Literata';
    if (!document.fonts.check(font)) void document.fonts.load(font).then(() => requestAnimationFrame(() => { if (active === c && !editing && here()) toQuote(); })).catch(() => {});
  }
  function show(next: 'quote' | 'page') {
    const back = mode === 'page' && next === 'quote';
    mode = next;
    if (next === 'page' && active) closeWhole ??= openLayer(() => { closeWhole = null; show('quote'); });   // Back returns to the quote
    else if (next === 'quote') { closeWhole?.(); closeWhole = null; }
    screen.dataset.mode = next;
    render();
    place();
    if (back) toQuote();                               // hidden text forgets how far it was scrolled
  }

  function render() {
    wholeBtn.hidden = mode !== 'quote';
    pageInput.value = String((active ? active.page : draft.photoPage) ?? '');
    sizePageInput();
    paintPic(); renderRail(); renderQuote(); renderActions(); renderMenu();
    keepDraft();
  }

  function renderRail() {
    const list = cards.filter((c) => !c.skipped), refocus = rail.contains(document.activeElement);
    rail.hidden = mode !== 'quote' || list.length < 2;
    rail.replaceChildren(...list.map((c, i) => h('button', {
      class: 'flag-tab' + (c.savedId ? ' saved' : '') + (c.kind === 'tapped' ? ' by-hand' : ''), style: `--flag:${c.hex}`,
      'aria-current': c === active ? 'true' : null,
      'aria-label': c.savedId ? t('Quote {n}, saved', { n: i + 1 }) : t('Quote {n}', { n: i + 1 }),
      onclick: () => open(c),
    }, c.savedId ? icon('saved') : String(i + 1))));
    rail.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    if (refocus) rail.querySelector<HTMLElement>('[aria-current]')?.focus();
  }

  const editor = h('textarea', { class: 'editor', 'aria-label': t('Quote text') }) as HTMLTextAreaElement;
  editor.oninput = () => { if (active) { active.edited = editor.value; active.touched = true; keepDraft(); } };
  const chosen = (c: Card) => c.edited ?? spanText(res.lines, c.col, c.start!, c.end!);
  /** Bring the quote into view with a line of what comes before it. */
  function toQuote() {
    const first = quoteBox.querySelector<HTMLElement>('.first');
    quoteBox.scrollTop = first ? first.getBoundingClientRect().top - quoteBox.getBoundingClientRect().top + quoteBox.scrollTop - 54 : 0;
  }

  function renderQuote() {
    const c = active;
    if (!c) { quoteBox.replaceChildren(); return; }
    if (c.lineIdx === null || !c.start || !c.end) {
      quoteBox.replaceChildren(h('p', { class: 'quote-empty' }, t('Couldn’t tell which line this tab points to. Find it on the page and tap it.')));
      return;
    }
    if (editing) { editor.value = chosen(c); quoteBox.replaceChildren(editor); return; }
    if (c.savedId || c.edited !== null) {
      quoteBox.replaceChildren(h('p', { class: 'quote-text' }, h('mark', { class: 'quote-mark still', style: `--flag:${c.hex}` }, chosen(c))));
      return;
    }
    // The whole column is there, so a quote can start or end anywhere on the page: scroll and tap.
    const scrolled = quoteBox.scrollTop;
    const [toks, a, b] = range(c);
    const mark = h('mark', { class: 'quote-mark', style: `--flag:${c.hex}` });
    const text = h('p', { class: 'quote-text' });
    let placed = false;
    toks.forEach((tok, k) => {
      const next = toks[k + 1];
      // A word split across lines ("mathe-" / "matics") reads as one word.
      const joins = !!next && next.li !== tok.li && tok.w.endsWith('-') && /^[a-z]/.test(next.w);
      const word = joins && !keepsHyphen(tok.w, next.w, res.lines) ? tok.w.slice(0, -1) : tok.w;
      const conf = res.lines[tok.li].words?.[tok.wi]?.conf ?? 1;
      const span = h('span', { class: 'w' + (conf < 0.6 ? ' low' : '') + (k === a ? ' first' : '') + (k === b ? ' last' : ''), 'data-k': k }, word);
      const inside = k >= a && k <= b;
      if (inside && !placed) { text.append(mark); placed = true; }
      (inside ? mark : text).append(span);
      const tight = !!next && CJK.test(tok.w.slice(-1)) && CJK.test(next.w[0]);   // no spaces inside Chinese
      if (!joins && !tight) (inside && k < b ? mark : text).append(' ');
    });
    quoteBox.replaceChildren(text);
    quoteBox.scrollTop = scrolled;
  }

  // Tapping a word moves whichever end of the quote is nearer to it.
  quoteBox.addEventListener('click', (e) => {
    const c = active, word = (e.target as HTMLElement).closest?.<HTMLElement>('.w');
    if (!word || !c || c.savedId || !c.start || !c.end) return;
    const k = Number(word.dataset.k), [toks, a, b] = range(c);
    if (k === a || k === b) return;
    const pos: Pos = [toks[k].li, toks[k].wi];
    [c.start, c.end] = k < a || (k < b && k - a < b - k) ? [pos, [toks[b].li, toks[b].wi]] : [[toks[a].li, toks[a].wi], pos];
    c.touched = true;
    const before = word.getBoundingClientRect().top;
    render(); if (!view.byHand) place();
    const after = quoteBox.querySelector(`[data-k="${k}"]`)?.getBoundingClientRect().top;
    if (after !== undefined) quoteBox.scrollTop += after - before;   // the tapped word stays under the finger
  });

  /** Not a tab, or not wanted. Undo brings it back; so does "Bring back tabs" on the whole page. */
  function removeActive() {
    const c = active;
    if (!c || c.savedId) return;
    c.skipped = true;
    advance();
    keepDraft();
    toast(c.kind === 'tapped' ? t('Quote removed') : t('Tab removed'), 6000, { label: t('Undo'), run: () => { if (here() && !photoGone) open(c); } });
  }

  /** On to the next unsaved quote, else rest on a saved one, else the bare page. */
  function advance() {
    const rest = left();
    const next = rest.find((c) => active && c.n > active.n) ?? rest[0] ?? cards.find((c) => c.savedId);
    quietUntil = Date.now() + 450;                     // a double tap must not save the next quote unseen
    if (next) { quoteBox.scrollTop = 0; open(next); } else { active = null; show('page'); }
  }

  let quietUntil = 0;
  function renderActions() {
    actions.hidden = false; hint.hidden = false;
    const c = active, set = (a: string | null, onA: () => void, b: string | null, onB: () => void) => {
      second.hidden = a === null; second.textContent = a ?? ''; second.onclick = onA;
      main.hidden = b === null; main.textContent = b ?? ''; main.onclick = () => { if (Date.now() > quietUntil) onB(); };
    };
    removeBtn.hidden = mode !== 'quote' || !c || !!c.savedId || editing;
    const done = isLast ? t('Finish') : t('Next photo');
    const anySaved = cards.some((x) => x.savedId);
    if (mode === 'page') {
      const skipped = cards.find((x) => x.skipped);
      hint.textContent = c || anySaved ? t('Tap a line or draw around text to add a quote') : skipped ? t('All tabs removed. Tap a line to add a quote') : t('No tabs found. Tap a line or draw around text to add a quote');
      const bringBack = () => { dismissToast(); for (const x of cards) x.skipped = false; open(skipped!); };
      if (c) set(t('Back to quote'), () => show('quote'), skipped ? t('Bring back tabs') : null, bringBack);
      else if (skipped) set(t('Bring back tabs'), bringBack, done, () => void allSaved().then(nextPhoto));
      else set(anySaved || !queuedId ? done : t('Delete photo'), () => void (anySaved || !queuedId ? allSaved().then(nextPhoto) : deletePhoto()), null, () => {});
      return;
    }
    if (!c) return;
    if (c.lineIdx === null || !c.start) {
      hint.hidden = true;
      set(null, () => {}, t('Find it on the page'), () => show('page'));
      return;
    }
    if (c.savedId) {
      hint.textContent = t('Saved to your quotes');
      set(t('Undo'), () => void unsave(c), left().length ? t('Next quote') : done, () => { if (left().length) advance(); else void allSaved().then(nextPhoto); });
      return;
    }
    const last = left().length < 2;
    const save_ = () => void saveAndMove(c);
    const label = !last ? t('Save') : isLast ? t('Save and finish') : t('Save, next photo');
    if (editing) {
      hint.hidden = true;
      set(null, () => {}, t('Done'), () => { editing = false; if (!chosen(c).trim()) c.edited = null; render(); toQuote(); });
    } else if (c.edited !== null) {
      hint.replaceChildren(t('Edited by you.') + ' ', h('button', { class: 'link', onclick: () => { c.edited = null; render(); toQuote(); } }, t('Use the page’s text again')));
      set(t('Edit text'), edit, label, save_);
    } else {
      hint.textContent = quoteBox.querySelector('.quote-mark .low') ? t('Check dotted words. Tap to move an end') : t('Tap a word to move the start or end');
      set(t('Edit text'), edit, label, save_);
    }
  }
  function edit() { editing = true; render(); editor.focus({ preventScroll: true }); }

  // ---- saving
  // Saves, page fixes and undos run one after another: two at once could pick the same id and overwrite a quote.
  let last: Promise<unknown> = Promise.resolve();
  const allSaved = () => inTurn(async () => {});
  function inTurn<T>(run: () => Promise<T>): Promise<T> {
    const turn = last.then(run, run);
    last = turn.catch(() => {});
    return turn;
  }
  // Packing the photo takes a second on a phone, so it starts while the quote is being read, not on Save.
  let files: Promise<{ blob: Blob; originalBlob?: Blob }> | null = null;
  const photoFiles = () => files ??= (async () => {
    const queued = queuedId ? await getQueuedScan(queuedId) : undefined;
    const originalBlob = queued?.originalPhoto ? await jpeg(resizeTo(queued.originalPhoto, queued.originalPhoto.height), 0.9) : undefined;
    return { blob: await jpeg(res.upright, 0.9), originalBlob };
  })();
  const packing = window.setTimeout(() => void photoFiles().catch(() => { files = null; }), 900);
  const pageNo = () => parsePage(pageInput.value);
  const pageOf = (c: Card) => c.page;
  function sizePageInput() { pageInput.style.width = Math.max(3, pageInput.value.length) + 'ch'; }
  // Typing a page number changes every quote on the same page of a spread, not the facing one.
  const sideOf = (c: Card) => c.lineIdx === null ? null : res.lines[c.lineIdx]?.block ?? null;
  let side: number | null = null;
  let samePage: Card[] = [], shownPage: PageNo | null = null;
  pageInput.addEventListener('focus', () => {
    shownPage = active ? active.page : draft.photoPage;
    // The side of the spread, not the number: a page with no number of its own shows its neighbour's.
    side = active ? sideOf(active) : null;
    samePage = side === null ? cards.filter((c) => c.page === shownPage) : cards.filter((c) => sideOf(c) === side);
    pageInput.select();
  });
  pageInput.addEventListener('input', () => {
    sizePageInput();
    const was = shownPage, now = pageNo();
    for (const c of samePage) { c.page = now; c.touched = true; }
    if (side === null || draft.photoPage === was) draft.photoPage = now;
    if (side !== null) draft.pages[side] = now;   // quotes added later get the right number too
    shownPage = now;
    keepDraft();
  });
  pageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') pageInput.blur(); });
  const saving = new Set<Card>();

  async function saveAndMove(c: Card) {
    main.disabled = true;
    const slow = window.setTimeout(() => { main.textContent = t('Saving…'); }, 250);
    try {
      if (!await inTurn(() => save(c)) || !here()) return;
      spoken.textContent = t('Saved');
      if (!left().length) { await nextPhoto(); return; }
      advance();
    } catch (error) {
      console.error(error);
      toast(t('Couldn’t save this quote. Try again.'));
    } finally {
      clearTimeout(slow);
      main.disabled = false;
      if (here()) renderActions();
    }
  }

  async function save(c: Card): Promise<boolean> {
    if (saving.has(c) || c.savedId || !c.start || !c.end || c.lineIdx === null) return false;
    const quote = (c.edited ?? spanText(res.lines, c.col, c.start, c.end)).trim();
    if (!quote) { toast(t('The quote is empty.')); return false; }
    saving.add(c);
    try {
    const similar = findSimilarPassage(quote, await passagesOf(book!.isbn13));
    if (similar && !await confirmDialog({
      title: t('Save this passage again?'),
      body: t('You may have already saved this passage{page}:\n\n{quote}', {
        page: similar.page !== null ? t(' (page {p})', { p: String(similar.page) }) : '', quote: similar.quote,
      }),
      confirmLabel: t('Save again'),
    })) return false;
    if (!draft.photoId || !await getPhoto(draft.photoId)) {   // it goes when its last quote is deleted
      const photoId = uid();
      // the image the text reader saw (≤ OCR_MAX), not the small preview:
      // legible when reviewing on the Mac, and a bad read can be rerun there
      await putPhoto({ id: photoId, isbn13: book!.isbn13, page: pageOf(c), ...await photoFiles(), exported: false });
      draft.photoId = photoId;                         // only once it is really stored
    }
    const notes = ['flagscan: owner confirmed on device'];
    if (c.proposed && (String(c.proposed[0]) !== String(c.start) || String(c.proposed[1]) !== String(c.end))) notes.push('owner moved the passage ends from the proposal');
    if (c.edited !== null) notes.push('owner edited the text');
    if (c.kind === 'tapped') notes.push('line tapped by owner (no flag detected)');
    const id = await newPassageId(book as Book, pageOf(c));
    await savePassage({
      id, isbn13: book!.isbn13, page: pageOf(c), quote,
      pointsAt: res.lines[c.lineIdx].text,
      flagType: c.kind,
      colour: c.kind === 'tapped' ? null : { hex: c.hex, name: c.name },
      countOnPage: owned,
      confidence: spanConfidence(res.lines, c.col, c.start, c.end),
      spot: quoteBounds(c),
      rationale: notes.join('; '),
      photoId: draft.photoId, savedAt: new Date().toISOString(), exported: false,
      capture: capture ? { ...capture, ocrWidth: res.upright.width, ocrHeight: res.upright.height, ocrConf: Math.round(res.ocrConf * 100) / 100 } : undefined,
    });
    c.savedId = id;
    if (queuedId) reviewSaved.add(id);
    keepDraft();
    return true;
    } finally { saving.delete(c); }
  }

  // a page number fixed after saving moves the saved passages with it
  pageInput.addEventListener('change', () => void inTurn(async () => {
    for (const c of cards) {
      if (!c.savedId) continue;
      const old = await getPassage(c.savedId);
      if (!old || old.page === c.page) continue;
      const id = await changePassage(old, old.quote, c.page);
      c.savedId = id;
      if (id !== old.id) savedIdChanged(old.id, id, c.page);
    }
    keepDraft();
  }).catch((error) => { console.error(error); toast(t('Couldn’t change the page number. Try again.')); }));

  const unsave = (c: Card) => inTurn(async () => {
    if (!c.savedId) return;
    const gone = await deletePassage(c.savedId);
    reviewSaved.drop(c.savedId);
    if (gone?.photo) draft.photoId = null;             // its photo went with it
    c.savedId = null;
    keepDraft();
    if (here()) { render(); toQuote(); }
  });

  const first = cards[draft.at] ?? cards[0];
  if (first && !first.skipped) open(first); else if (left().length) open(left()[0]); else show('page');
  requestAnimationFrame(toQuote);
  if (queuedId) void nextScan(queuedId).then(async (next) => {
    isLast = !next;
    if (!here()) return;
    renderActions();
    // Read the one after this in the meantime (after a reload nothing has been read yet).
    if (next && !peekScan(next.scan.id)) {
      const full = await getQueuedScan(next.scan.id);
      if (full && here()) void readScan(full.id, full.photo, next.book.lang, full.capture).catch(() => {});
    }
  });
  // leaving the page sends what was saved on it (when the Mac is reachable)
  return () => { clearTimeout(packing); resized.disconnect(); if (cards.some((c) => c.savedId)) void autoSync(); };
}
