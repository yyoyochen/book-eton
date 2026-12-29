import { appStorage, studioPreview, type Motion } from '../preview-mode';
import type { PreviewSample } from '../design-studio/sample';
import { ScanAudio as Audio, playBeep } from '../scan-sound';
import { prefs } from '../preferences';
// Camera first: scan the ISBN, then point at flagged pages.
import { h, put } from '../ui';
import { openLayer } from '../layers';
import { icon } from '../icons';
import { navPill } from '../nav';
import { visualDuration } from '../visual-style';
import { t as translate } from '../i18n';
import cameraCopy from '../camera-copy.json';

const copy: Record<string, string> = cameraCopy;
const t = (key: string, vars: Record<string, string | number> = {}) => translate(copy[key] ?? key, vars);
import { barcodeDetector, type Barcode } from '../barcode';
import { lookup, makeBook, toIsbn13, validIsbn13, guessLang, slugify } from '../books';
import { allBooks, getBook, passagesOf, putBook, type Book } from '../db';
import { bookFromShelf, shelfBook } from '../sync';
import { addFound, bookFinder, catalogResults } from '../book-finder';
import { bookIsStale, currentBook, go, recentIsbns, setBook, setPendingPhoto, touchBook } from '../state';
import { warmOcr } from '../ocr';
import { coverSrc } from '../cover-src';
import type { Band } from '../vision/band';
import { queueScan, queuedScans, scanBook, removeQueuedScan, replaceQueuedScan, retakeScanId, setActiveScanId, setRetakeScanId } from '../scan-queue';
import { readScan } from '../scan-processing';

interface Track { tip: [number, number]; hex: string; band: Band | null; seen: number; missed: number }

const LIVE_H = 480;

export async function cameraScreen(root: HTMLElement, sample?: PreviewSample): Promise<() => void> {
  const retakeId = location.hash.startsWith('#/retake') ? retakeScanId : null;
  if (!retakeId) { setActiveScanId(null); setRetakeScanId(null); if (!sample) setPendingPhoto(null); }
  let book = (retakeId ? await scanBook(retakeId) : undefined) ?? await currentBook();
  // A book left active from an earlier session must be confirmed before pages are saved to it.
  let stale = !!book && !sample && !retakeId && bookIsStale();
  const visualStyle = getComputedStyle(root);
  let stream: MediaStream | null = null;
  let photoSize: { imageWidth: number; imageHeight: number } | undefined;
  let stopped = false;
  let torch = false;
  let tracks: Track[] = [];
  let scanOutline: Barcode['cornerPoints'] = [];
  let outlineTimer: number | undefined;
  let ringTimer: number | undefined;
  let shutterTimer: number | undefined;
  let lookingUp = false;
  let lastLiveIsbn: string | undefined;
  let missingBook: { isbn: string; macUp: boolean } | undefined;

  const video = h('video', { class: 'cam', playsInline: true, muted: true, autoplay: true }) as HTMLVideoElement;
  if (sample) video.poster = sample.poster;
  const overlay = h('canvas', { class: 'overlay' });
  const status = h('div', { class: 'status' });
  const notice = h('div', { class: 'camera-notice', role: 'status', hidden: true });
  let noticeTimer: number | undefined;
  let noticeVersion = 0;
  function cameraNotice(message: string, ms = 2600, action?: { label: string; run: () => void }) {
    const version = ++noticeVersion;
    clearTimeout(noticeTimer);
    notice.replaceChildren(h('span', {}, message));
    if (action) notice.append(h('button', { class: 'camera-notice-action', onclick: () => { clear(); action.run(); } }, action.label));
    notice.hidden = false;
    status.hidden = true;
    function clear() {
      if (version !== noticeVersion) return;
      clearTimeout(noticeTimer);
      notice.hidden = true;
      status.hidden = false;
    }
    if (ms > 0) noticeTimer = window.setTimeout(clear, ms);
    return clear;
  }
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true }) as HTMLInputElement;
  const shutter = h('button', { class: 'shutter', 'aria-label': t('Read page'), onclick: () => freeze() }, icon('shutter'));
  const torchBtn = h('button', { class: 'round', title: t('Torch'), 'aria-label': t('Torch'), onclick: () => toggleTorch() }, icon('light'));
  const addBook = h('button', { class: 'link', hidden: true, onclick: () => {
    if (missingBook) manualForm(missingBook.isbn, missingBook.macUp);
  } }, t('Add book'));
  const ring = h('div', { class: 'focus-ring', hidden: true });
  const queueBtn = h('button', { class: 'scan-queue-button', hidden: true, onclick: () => go('#/scan-queue') });
  async function refreshQueue() {
    const scans = await queuedScans();
    queueBtn.hidden = !scans.length;
    if (scans.length) {
      const last = scans[scans.length - 1];
      queueBtn.replaceChildren(h('img', { src: last.thumbnail, alt: '' }), h('span', {}, scans.length === 1 ? t('Review 1 photo') : t('Review {n} photos', { n: scans.length })));
    }
  }
  async function enqueue(photo: ReturnType<typeof bitmapPixels>, capture: import('../state').Capture) {
    if (!book) return;
    try {
      const photoBook = book;
      const scan = retakeId ? await replaceQueuedScan(retakeId, photo, capture, () => stopped) : await queueScan(photoBook.isbn13, photo, capture);
      if (!scan) return;                               // the retake was cancelled meanwhile
      void readScan(scan.id, scan.photo, photoBook.lang, scan.capture).catch((error) => console.error('Background scan failed', error));
      if (retakeId) {
        if (stopped) return;
        setRetakeScanId(null); setActiveScanId(scan.id); setPendingPhoto(scan.photo, scan.capture); go('#/page', true); return;
      }
      await refreshQueue();
      // A suggestion only: the photo is already saved and can be read as it is.
      if (scan.soft && !stopped) cameraNotice(t('This photo looks blurry'), 6000, { label: t('Retake'), run: () => {
        void removeQueuedScan(scan.id).then(refreshQueue).catch((error) => console.error('Could not remove the blurry photo', error));
      } });
    }
    catch { cameraNotice(t('Couldn’t keep this photo. Please try again.')); }
  }
  void refreshQueue();
  const pickBtn = h('button', { class: 'camera-pick', hidden: true, onclick: () => void showSwitcher() }, t('Choose a book'));
  const photoBtn = h('button', { class: 'round', title: t('Use a photo'), onclick: () => file.click() }, icon('photo'));
  // Active-book chip: says which book pages are saved to. Tap = switch book, ✕ = no book.
  const chipCover = h('span', { class: 'chip-cover' });
  const chipTitle = h('span', { class: 'chip-title' });
  const chipSub = h('span', { class: 'chip-sub' });
  const coverBtn = h('button', { class: 'chip-main', 'aria-expanded': 'false', onclick: () => {
    if (!book) return;
    if (stale) { stale = false; touchBook(); paintChrome(); }
    void showSwitcher();
  } }, chipCover, h('span', { class: 'chip-text' }, chipTitle, chipSub));
  const clearBtn = h('button', { class: 'chip-clear', 'aria-label': t('Stop saving to this book'), onclick: () => {
    const was = book;
    clearBook();
    if (was) cameraNotice(t('No book chosen'), 6000, { label: t('Undo'), run: () => { if (!stopped && !book) choose(was); } });
  } }, icon('close'));
  const chip = h('div', { class: 'book-chip', hidden: true }, coverBtn, clearBtn);

  const sheet = h('div', { class: 'sheet', hidden: true });
  const soundBtn = h('button', { class: 'link', hidden: !prefs.sound || !Audio, onclick: (e: Event) => {
    e.stopPropagation();
    void unlockAudio(true);
  } }, t('Enable scan sound'));

  root.replaceChildren(
    h('div', { class: 'camera' },
      video, overlay, ring,
      h('header', { class: 'top' }, retakeId ? h('strong', {}, t('Retake photo')) : chip,
        retakeId ? null : navPill('camera')),
      h('footer', { class: 'controls' }, retakeId ? h('button', { onclick: () => { setRetakeScanId(null); go('#/page', true); } }, t('Cancel retake')) : queueBtn, status, notice, h('div', { class: 'row' }, photoBtn, pickBtn, shutter, h('div', { class: 'stack' }, torchBtn)), addBook),
      sheet, file),
  );

  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      if (!book || stale) { await scanStill(bmp); return; }
      touchBook();
      await enqueue(bitmapPixels(bmp), { source: 'file', width: bmp.width, height: bmp.height });
    } catch {
      cameraNotice(t('Couldn’t read this photo.'));
    }
  };

  let paintId = 0;
  function paintChrome() {
    chip.hidden = !book;
    chip.classList.toggle('stale', stale);
    if (book) {
      const b = book;
      put(chipCover, coverArt(b));
      chipTitle.textContent = b.title;
      coverBtn.setAttribute('aria-label', stale ? t('Still on {title}? Tap to continue', { title: b.title }) : t('Saving to {title}. Change book', { title: b.title }));
      if (stale) chipSub.textContent = t('Still on this book? Tap to continue');
      else {
        chipSub.textContent = t('Saving pages here');
        const id = ++paintId;
        void passagesOf(b.isbn13).then((ps) => {
          if (id === paintId && book === b && !stale) chipSub.textContent = ps.length ? t('{n} saved', { n: ps.length }) : t('Saving pages here');
        });
      }
    }
    shutter.hidden = !book || stale;
    pickBtn.hidden = !!book || !!retakeId;
    torchBtn.hidden = !stream?.getVideoTracks()[0]?.getCapabilities?.().hasOwnProperty('torch');
    status.textContent = !book ? t('Scan a book’s barcode') :
      stale ? t('Tap the book to continue, or scan another') : t('Take a photo of a page with quotes to save');
  }

  function clearBook() {
    book = null;
    stale = false;
    setBook(null);
    tracks = [];
    draw();
    closeSheet();
    paintChrome();
  }

  async function showSwitcher() {
    const current = book;
    const others: Book[] = [];
    for (const isbn of recentIsbns()) {
      if (isbn === current?.isbn13 || others.length >= 5) continue;
      const b = await getBook(isbn);
      if (b && !b.example) others.push(b);
    }
    const mine = (await allBooks()).filter((b) => !b.example);
    for (const b of mine) {
      if (others.length >= 5) break;
      if (b.isbn13 !== current?.isbn13 && !others.some((item) => item.isbn13 === b.isbn13)) others.push(b);
    }
    if (stopped || book !== current) return;
    const row = (b: Book, here: boolean) => h('button', { class: 'book-pick' + (here ? ' here' : ''), 'aria-current': here ? 'true' : undefined,
      onclick: () => { closeSheet(); if (!here) switchTo(b, current); } },
      h('span', { class: 'chip-cover' }, coverArt(b)),
      h('span', { class: 'chip-text' }, h('span', { class: 'chip-title' }, b.title), h('span', { class: 'chip-sub' }, here ? t('Saving pages here') : b.author)));
    if (current) coverBtn.setAttribute('aria-expanded', 'true');
    openSheet(
      h('h2', { class: 'sheet-title' }, current ? t('Change book') : t('Choose a book')),
      bookFinder(mine, (b) => { closeSheet(); switchTo(b, current); },
        async (hit) => { const b = await addFound(hit); if (!stopped) { closeSheet(); switchTo(b, current); } },
        [...(current ? [row(current, true)] : []), ...others.map((b) => row(b, false))]),
      h('div', { class: 'sheet-foot' },
        h('button', { onclick: () => go('#/library') }, t('All books')),
        current ? h('button', { onclick: () => { closeSheet(); clearBook(); } }, t('Scan a new book')) : null),
    ).focus();
  }
  function switchTo(b: Book, prev: Book | null) {
    choose(b);
    chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
    if (prev && prev.isbn13 !== b.isbn13)
      cameraNotice(t('Saving to {title}', { title: b.title }), 5000, { label: t('Undo'), run: () => { if (!stopped) choose(prev); } });
  }

  // ---- camera
  // Phones have several back lenses, and "the back camera" is often the
  // ultra-wide one, which can't focus close: page text comes out soft and
  // flags are missed. Prefer a back lens that reports continuous autofocus,
  // and remember the choice.
  const LENS_KEY = 'flagscan.lens';
  let lenses: string[] = [];

  const open = (deviceId?: string) => navigator.mediaDevices.getUserMedia({
    video: deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } }
      : { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  const caps = (s: MediaStream) => (s.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { focusMode?: string[]; pointsOfInterest?: unknown };
  const canFocus = (s: MediaStream) => !!caps(s).focusMode?.includes('continuous');
  const stopAll = (s: MediaStream | null) => s?.getTracks().forEach((tr) => tr.stop());

  async function backLenses(): Promise<string[]> {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    for (const d of all) names.set(d.deviceId, d.label);
    const back = all.filter((d) => /back|rear|environment|後|背/i.test(d.label));
    return (back.length ? back : all).map((d) => d.deviceId).filter(Boolean);
  }

  async function openBest(): Promise<MediaStream> {
    const saved = appStorage.getItem(LENS_KEY);
    if (saved) { try { return await open(saved); } catch { appStorage.removeItem(LENS_KEY); } }
    let s = await open();
    lenses = await backLenses();          // labels only exist once access is granted
    if (canFocus(s) || lenses.length < 2) return s;
    const current = s.getVideoTracks()[0]?.getSettings().deviceId;
    stopAll(s);                            // phones open one camera at a time
    for (const id of lenses) {
      if (id === current) continue;
      let t2: MediaStream | null = null;
      try { t2 = await open(id); } catch { t2 = null; }
      if (t2 && canFocus(t2)) { appStorage.setItem(LENS_KEY, id); return t2; }
      stopAll(t2);
    }
    return open(current || undefined);     // none focuses better: back to the default
  }

  async function focusContinuous() {
    const tr = stream?.getVideoTracks()[0];
    if (tr && stream && canFocus(stream)) {
      try { await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }); } catch { /* not supported */ }
    }
  }

  // Some listed "lenses" open but send only black frames (helper sensors),
  // or fail to open while the previous one is still closing. A switch is only
  // kept once real picture arrives; anything else is skipped, and the last
  // lens that worked comes back, so the screen is never left black.
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  const probe = document.createElement('canvas');
  probe.width = probe.height = 16;
  const currentLens = () => stream?.getVideoTracks()[0]?.getSettings().deviceId ?? '';

  async function showsPicture(ms = 2500): Promise<boolean> {
    const g = probe.getContext('2d', { willReadFrequently: true })!;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (video.readyState >= 2 && video.videoWidth) {
        g.drawImage(video, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
        if (sum / (16 * 16 * 3) > 4) return true;
      }
      await sleep(150);
    }
    return false;
  }

  /** Switch to a lens; true only if it shows a picture. Why not, in `why`. */
  async function useLens(id: string | undefined, why: string[]): Promise<boolean> {
    stopAll(stream);
    stream = null;
    for (let attempt = 0; attempt < 2 && !stream; attempt++) {
      try { stream = await open(id); } catch (e) { why.push((e as Error).name); await sleep(500); }
    }
    if (!stream) return false;
    if (stream.getVideoTracks()[0]?.getSettings().facingMode === 'user') { why.push('front camera'); return false; }
    video.srcObject = stream;
    await video.play().catch(() => {});
    if (await showsPicture()) return true;
    why.push('black');
    return false;
  }

  const names = new Map<string, string>();
  const lensName = (id: string) => names.get(id) || t('unnamed lens');

  function showFocus(x: number, y: number) {
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.hidden = false;
    ring.classList.remove('go');
    void ring.offsetWidth;
    ring.classList.add('go');
    clearTimeout(ringTimer);
    ringTimer = window.setTimeout(() => { ring.hidden = true; }, visualDuration(visualStyle, '--motion-focus', 800) + 100);
  }

  // tap the picture to focus there (where the browser can), else re-trigger autofocus
  video.addEventListener('click', async (ev) => {
    const tr = stream?.getVideoTracks()[0];
    if (!tr && !sample) return;
    const r = video.getBoundingClientRect();
    const frame = previewFrame(r);
    if (!frame) return;
    const x = (ev.clientX - r.left - frame.left) / frame.width;
    const y = (ev.clientY - r.top - frame.top) / frame.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    showFocus(ev.clientX - r.left, ev.clientY - r.top);
    if (!tr || !stream) return;
    const c = caps(stream);
    const modes = c.focusMode ?? [];
    try {
      if (c.pointsOfInterest !== undefined || modes.includes('single-shot')) {
        await tr.applyConstraints({ advanced: [{ pointsOfInterest: [{ x, y }], focusMode: modes.includes('single-shot') ? 'single-shot' : 'continuous' } as MediaTrackConstraintSet] });
        if (modes.includes('continuous')) setTimeout(() => void focusContinuous(), 2500);
      } else await focusContinuous();
    } catch { /* not supported here */ }
  });

  async function start() {
    try {
      stream = await openBest();
      if (stopped) { stopAll(stream); return; }
      if (!lenses.length) lenses = await backLenses();
      video.srcObject = stream;
      await video.play().catch(() => {});
      // a remembered lens that now shows only black: forget it, use the default
      if (!(await showsPicture()) && appStorage.getItem(LENS_KEY)) {
        appStorage.removeItem(LENS_KEY);
        if (!(await useLens(undefined, []))) throw new Error('no picture');
      }
      await focusContinuous();
      const IC = (globalThis as any).ImageCapture;
      if (IC && stream) {
        const track = stream.getVideoTracks()[0];
        void Promise.resolve().then(() => new IC(track).getPhotoCapabilities()).then((cap: any) => {
          if (stopped || stream?.getVideoTracks()[0] !== track) return;
          const width = cap.imageWidth?.max, height = cap.imageHeight?.max;
          if (width > 0 && height > 0) {
            const scale = Math.min(1, Math.sqrt(12_000_000 / (width * height)));
            photoSize = { imageWidth: Math.round(width * scale), imageHeight: Math.round(height * scale) };
          }
        }).catch(() => {});
      }
    } catch (e) {
      status.textContent = (e as Error).name === 'NotAllowedError'
        ? t('Camera blocked. Allow camera access for this site, or use a photo.')
        : t('Camera not available. Use a photo instead.');
      status.classList.add('warn');
      return;
    }
    paintChrome();
    loop();
  }

  async function toggleTorch() {
    const tr = stream?.getVideoTracks()[0];
    if (!tr) return;
    torch = !torch;
    try { await tr.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] }); } catch { torch = false; }
    torchBtn.classList.toggle('on', torch);
  }

  // ---- live loop: keep scanning ISBNs while a book is selected
  const worker = sample ? null : new Worker(new URL('../live.worker.ts', import.meta.url), { type: 'module' });
  let busy = false, frameId = 0;
  const small = document.createElement('canvas');
  if (worker) worker.onmessage = (e) => {
    busy = false;
    if (stopped || !book) return;
    updateTracks(e.data.flags);
    draw();
  };

  function showBarcode(corners: Barcode['cornerPoints']) {
    scanOutline = corners;
    clearTimeout(outlineTimer);
    draw();
    outlineTimer = window.setTimeout(() => {
      scanOutline = [];
      draw();
    }, visualDuration(visualStyle, '--motion-barcode', 450));
  }

  async function scanVideo() {
    try {
      const codes = await (await barcodeDetector()).detect(video);
      if (stopped || !sheet.hidden) return;
      const hit = codes.find((c) => (stale || c.rawValue !== book?.isbn13) &&
        c.rawValue !== lastLiveIsbn && validIsbn13(c.rawValue));
      if (!hit) return;
      lastLiveIsbn = hit.rawValue;
      showBarcode(hit.cornerPoints.map(({ x, y }) => ({ x: x / video.videoWidth, y: y / video.videoHeight })));
      await onIsbn(hit.rawValue, true);
    } catch { /* detector warming up */ }
  }

  function loop() {
    let lastBar = 0;
    let detecting = false;
    const tick = (now: number) => {
      if (stopped) return;
      if (video.readyState >= 2) {
        if (!retakeId && !detecting && !lookingUp && sheet.hidden && now - lastBar > (book ? 450 : 250)) {
          lastBar = now;
          detecting = true;
          void scanVideo().finally(() => { detecting = false; });
        }
        if (book && !stale && !busy) {
          busy = true;
          const s = LIVE_H / video.videoHeight;
          small.width = Math.round(video.videoWidth * s); small.height = LIVE_H;
          const g = small.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(video, 0, 0, small.width, small.height);
          const im = g.getImageData(0, 0, small.width, small.height);
          worker?.postMessage({ id: ++frameId, data: im.data, width: im.width, height: im.height }, [im.data.buffer]);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function updateTracks(found: { tip: [number, number]; hex: string; band: Band | null }[]) {
    const used = new Set<number>();
    for (const tr of tracks) {
      let bi = -1, bd = 0.06;
      found.forEach((f, i) => {
        const d = Math.hypot(f.tip[0] - tr.tip[0], f.tip[1] - tr.tip[1]);
        if (!used.has(i) && d < bd) { bd = d; bi = i; }
      });
      if (bi < 0) { tr.missed++; continue; }
      used.add(bi);
      const f = found[bi];
      const a = 0.5;   // smoothing: markers glide instead of jittering
      tr.tip = [tr.tip[0] * (1 - a) + f.tip[0] * a, tr.tip[1] * (1 - a) + f.tip[1] * a];
      if (f.band && tr.band) {
        tr.band = { x0: tr.band.x0 * (1 - a) + f.band.x0 * a, x1: tr.band.x1 * (1 - a) + f.band.x1 * a, y0: tr.band.y0 * (1 - a) + f.band.y0 * a, y1: tr.band.y1 * (1 - a) + f.band.y1 * a };
      } else tr.band = f.band;
      tr.hex = f.hex; tr.seen++; tr.missed = 0;
    }
    found.forEach((f, i) => { if (!used.has(i)) tracks.push({ ...f, seen: 1, missed: 0 }); });
    tracks = tracks.filter((tr) => tr.missed < 3);
    const shown = tracks.filter((tr) => tr.seen >= 2).length;
    status.textContent = shown ? (shown === 1 ? t('1 flag') : t('{n} flags', { n: shown })) : t('Take a photo of a page with quotes to save');
    shutter.classList.toggle('ready', shown > 0);
  }

  // The centered image inside the viewfinder, matching CSS object-fit: contain.
  function previewFrame(box: { width: number; height: number }) {
    const videoWidth = sample?.photo.width ?? video.videoWidth;
    const videoHeight = sample?.photo.height ?? video.videoHeight;
    if (!videoWidth || !videoHeight || !box.width || !box.height) return null;
    const scale = Math.min(box.width / videoWidth, box.height / videoHeight);
    const width = videoWidth * scale;
    const height = videoHeight * scale;
    return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
  }

  function draw() {
    const r = overlay.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    overlay.width = r.width * dpr; overlay.height = r.height * dpr;
    const g = overlay.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r.width, r.height);
    const frame = previewFrame(r);
    if (!frame) return;
    const X = (fx: number) => frame.left + fx * frame.width;
    const Y = (fy: number) => frame.top + fy * frame.height;
    for (const tr of tracks) {
      if (tr.seen < 2) continue;
      if (tr.band) {
        g.fillStyle = tr.hex + '40';
        g.strokeStyle = tr.hex;
        g.lineWidth = 2.5;
        const x = X(tr.band.x0), y = Y(tr.band.y0), w = X(tr.band.x1) - x, hh = Y(tr.band.y1) - y;
        g.beginPath(); g.roundRect(x - 4, y - 2, w + 8, hh + 4, 6); g.fill(); g.stroke();
      }
      g.fillStyle = tr.hex; g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.arc(X(tr.tip[0]), Y(tr.tip[1]), 9, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (scanOutline.length === 4) {
      g.beginPath();
      for (const { x, y } of scanOutline) g.lineTo(X(x), Y(y));
      g.closePath();
      g.strokeStyle = visualStyle.getPropertyValue('--barcode-feedback').trim() || '#2bff6a';
      g.lineWidth = 3;
      g.shadowColor = '#000';
      g.shadowBlur = 4;
      g.stroke();
    }
  }

  // ---- freeze the page at full resolution
  async function freeze() {
    if (!book || stale) return;
    touchBook();
    if (sample) {
      if (studioPreview) { setPendingPhoto(sample.photo); go('#/page'); }
      else await enqueue(sample.photo, { source: 'file', width: sample.photo.width, height: sample.photo.height });
      return;
    }
    if (!stream) { file.click(); return; }       // no camera: pick or take a photo instead
    shutter.disabled = true;
    const captureStarted = performance.now();
    try {
      const tr = stream.getVideoTracks()[0];
      const IC = (globalThis as any).ImageCapture;
      let bmp: ImageBitmap | null = null;
      let source: 'photo' | 'video-frame' = 'photo';
      if (IC) {
        try {
          const camera = new IC(tr);
          try { bmp = await createImageBitmap(await camera.takePhoto(photoSize)); }
          catch {
            if (photoSize) bmp = await createImageBitmap(await camera.takePhoto());
          }
        } catch { bmp = null; }
      }
      if (!bmp) { bmp = await createImageBitmap(video); source = 'video-frame'; }
      await enqueue(bitmapPixels(bmp), { source, width: bmp.width, height: bmp.height, lens: lensName(currentLens()), captureMs: Math.round(performance.now() - captureStarted) });
    } finally {
      shutter.disabled = false;
    }
  }

  // ---- beep on a good scan
  let audio: AudioContext | undefined;

  function audioContext() {
    if (!audio && Audio) {
      audio = new Audio();
      audio.onstatechange = paintSound;
    }
    return audio;
  }

  function paintSound() {
    soundBtn.hidden = !prefs.sound || !Audio || audio?.state === 'running';
  }

  async function unlockAudio(preview = false) {
    try {
      const ctx = audioContext();
      if (!ctx) return;
      // Resume from a trusted tap so mobile autoplay restrictions allow audio.
      if (ctx.state !== 'running') await ctx.resume();
      if (preview && !stopped) playBeep(ctx);
    } catch { /* a scan can still use visual feedback */ }
    paintSound();
  }

  const unlockOnTap = () => { if (prefs.sound && audio?.state !== 'running') void unlockAudio(); };
  root.addEventListener('click', unlockOnTap);

  function beep() {
    if (!prefs.sound) return;
    try {
      // Browsers that already allow autoplay can sound the first scan.
      const ctx = audioContext();
      if (ctx) playBeep(ctx);
    } catch { /* a scan can still use visual feedback */ }
  }

  // ---- books
  async function onIsbn(code: string, live = false) {
    if (!validIsbn13(code)) { status.textContent = t('Not a book barcode'); return; }
    if (lookingUp) return;
    lookingUp = true;
    missingBook = undefined;
    addBook.hidden = true;
    closeSheet();
    beep();
    let clearLookingUp: (() => void) | undefined;
    try {
      const known = await getBook(code);
      if (known) { showBook(known, known.shelfId ? 'known' : 'phone'); return; }
      clearLookingUp = cameraNotice(t('Looking up the book…'), 0);
      // The Mac can resolve the book and add it to the shelf with its size.
      let r = !__PUBLIC__ && prefs.autoSync ? await shelfBook(code) : { kind: 'offline' as const };
      if (r.kind === 'shelf') { await keep(bookFromShelf(code, r.book, makeBook), r.known ? 'known' : 'added'); return; }
      const found = studioPreview ? null : await lookup(code);
      if (found && r.kind === 'not-found') {
        r = await shelfBook(code, found.title, found.author);
        if (r.kind === 'shelf') { await keep(bookFromShelf(code, r.book, makeBook), 'added'); return; }
      }
      clearLookingUp();
      if (found) await keep(makeBook(code, found), 'phone');
      else if (!stopped && live) {
        missingBook = { isbn: code, macUp: r.kind !== 'offline' };
        addBook.hidden = false;
        cameraNotice(t('This book isn’t in the online catalogues. Type it in once:'));
      } else if (!stopped) manualForm(code, r.kind !== 'offline');
    } catch {
      if (!stopped) {
        lastLiveIsbn = undefined;
        cameraNotice(t('Couldn’t look up this book.'));
      }
    } finally {
      clearLookingUp?.();
      lookingUp = false;
    }
  }

  function showBook(b: Book, how: 'known' | 'added' | 'phone') {
    if (stopped) return;
    const prev = book;
    if (prev && prev.isbn13 !== b.isbn13) { switchTo(b, prev); return; }
    choose(b);
    cameraNotice(t(how === 'known' ? 'Already on your shelf' :
      how === 'added' ? 'Added to your shelf' : 'Book chosen'));
  }

  async function keep(b: Book, how: 'known' | 'added' | 'phone') {
    await putBook(b);
    showBook(b, how);
  }

  async function scanStill(bmp: ImageBitmap) {
    try {
      const codes = await (await barcodeDetector()).detect(bmp);
      const code = codes.map((c) => c.rawValue).find((v) => /^\d{13}$/.test(v));
      if (code) { await onIsbn(code); return; }
    } catch { /* fall through */ }
    cameraNotice(t('Not a book barcode'));
  }

  function choose(b: Book) {
    book = b;
    stale = false;
    missingBook = undefined;
    addBook.hidden = true;
    setBook(b);
    tracks = [];
    closeSheet();
    paintChrome();
    if (!studioPreview) warmOcr(b.lang);
  }

  function coverArt(b: Book) {
    const placeholder = h('span', { class: 'cover-placeholder', 'aria-hidden': 'true' });
    const src = coverSrc(b);
    if (!src) return placeholder;
    const img = h('img', { src, alt: '' });
    img.addEventListener('error', () => img.replaceWith(placeholder), { once: true });
    return img;
  }


  function manualForm(isbn: string, macUp = false) {
    const title = h('input', { placeholder: t('Title'), autocomplete: 'off' }) as HTMLInputElement;
    const author = h('input', { placeholder: t('Author'), autocomplete: 'off' }) as HTMLInputElement;
    // The barcode is unknown, but the book is often listed under another edition: its name fills the form.
    const online = catalogResults(() => [], async (hit) => {
      const b = await addFound(hit, isbn);
      if (!stopped) showBook(b, 'phone');
    }, t('This one'));
    title.addEventListener('input', () => online.update(title.value));
    openSheet(
      h('p', {}, t('This barcode isn’t in the online catalogues. Type the title:')),
      h('p', { class: 'muted mono' }, 'ISBN ' + isbn),
      title, online.box, author,
      h('button', {
        class: 'primary wide',
        onclick: async () => {
          if (!title.value.trim()) { title.focus(); return; }
          const b: Book = {
            isbn13: isbn, title: title.value.trim(), author: author.value.trim(), source: 'manual',
            lang: guessLang(title.value), slug: slugify(title.value, isbn), scannedAt: new Date().toISOString(), exported: false,
          };
          if (!__PUBLIC__ && macUp && prefs.autoSync) {
            const r = await shelfBook(isbn, b.title, b.author);
            if (r.kind === 'shelf') { await keep({ ...bookFromShelf(isbn, r.book, makeBook), source: 'manual' }, 'added'); return; }
          }
          await keep(b, 'phone');
        },
      }, t('Save')),
    );
    title.focus();
  }

  let releaseSheet: () => void = () => {};
  function openSheet(...kids: (Node | null)[]) {
    const close = h('button', { class: 'sheet-close', 'aria-label': t('Close'), onclick: closeSheet }, icon('close'));
    put(sheet, close, ...kids);
    if (sheet.hidden) releaseSheet = openLayer(closeSheet);   // Back closes it
    sheet.hidden = false;
    sheet.scrollTop = 0;
    return close;
  }

  function closeSheet() {
    releaseSheet();
    sheet.hidden = true;
    if (coverBtn.getAttribute('aria-expanded') === 'true') {
      coverBtn.setAttribute('aria-expanded', 'false');
      coverBtn.focus();
    }
  }

  function playPreviewMotion(event: Event) {
    if (!sample || stopped) return;
    const motion = (event as CustomEvent<Motion>).detail;
    if (motion === 'focus') {
      const r = video.getBoundingClientRect();
      showFocus(r.width / 2, r.height / 2);
    } else if (motion === 'barcode') showBarcode(sample.corners);
    else if (motion === 'shutter') {
      const flag = sample.result.targets[0].flag;
      tracks = [];
      const replay = () => updateTracks([{ tip: flag.tip, hex: flag.hex, band: null }]);
      replay();
      requestAnimationFrame(() => {
        if (stopped) return;
        replay();
        draw();
        clearTimeout(shutterTimer);
        shutterTimer = window.setTimeout(() => { tracks = []; paintChrome(); shutter.classList.remove('ready'); draw(); }, 1500);
      });
    }
  }

  paintChrome();
  if (sample) root.addEventListener('book-scan-camera-motion', playPreviewMotion);
  else {
    if (book) warmOcr(book.lang);
    void start();
  }

  return () => {
    stopped = true;
    window.clearTimeout(outlineTimer);
    clearTimeout(ringTimer);
    clearTimeout(shutterTimer);
    clearTimeout(noticeTimer);
    root.removeEventListener('book-scan-camera-motion', playPreviewMotion);
    worker?.terminate();
    stream?.getTracks().forEach((tr) => tr.stop());
    root.removeEventListener('click', unlockOnTap);
    if (audio) {
      audio.onstatechange = null;
      void audio.close().catch(() => {});
    }
  };
}

export function langPicker(b: Book, on: (l: Book['lang']) => void) {
  const mk = (l: Book['lang'], label: string) =>
    h('button', {
      class: 'seg' + (b.lang === l ? ' on' : ''),
      onclick: (e: Event) => {
        on(l);
        (e.currentTarget as HTMLElement).parentElement!.querySelectorAll('.seg').forEach((x) => x.classList.remove('on'));
        (e.currentTarget as HTMLElement).classList.add('on');
      },
    }, label);
  return h('div', { class: 'field' }, h('span', { class: 'muted' }, t('Text on its pages')),
    h('div', { class: 'segs' }, mk('eng', t('English')), mk('chi_tra', t('Chinese'))));
}

export function bitmapPixels(bmp: ImageBitmap) {
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);
  return { data: im.data, width: im.width, height: im.height, channels: 4 as const };
}
