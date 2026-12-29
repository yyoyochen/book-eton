import './layers';
import './book-fonts';
import './fonts.css';
import './styles.css';
import './review.css';
import { cameraScreen } from './screens/camera';
import { reviewScreen } from './screens/review';
import { scanQueueScreen } from './screens/scan-queue';
import { scanCompleteScreen } from './screens/scan-complete';
import { libraryScreen } from './screens/library';
import { currentBook, go, pendingPhoto, setBook, setPendingPhoto } from './state';
import { db, getBook, putBook } from './db';
import { lookup, makeBook } from './books';
import { settingsScreen } from './screens/settings';
import { autoSync } from './sync';
import { startIconSync, watchAppIcons } from './icons';
import { startTypographySync } from './typography';
import { studioPreview, previewCommand, previewReady, type PreviewCommand } from './preview-mode';
import type { PreviewSample } from './design-studio/sample';
import { toast } from './ui';
import { t } from './i18n';
import { watchKeyboard } from './keyboard';

// `npm run dev` always runs the real app in demo mode (pretend camera, sample books); ?demo=0 turns it off.
if (import.meta.env.DEV && !studioPreview && !location.search.includes('demo=0')) await (await import('./demo')).startDemo();

const root = document.getElementById('app')!;
watchAppIcons(root);
startIconSync();
if (!studioPreview) startTypographySync(document.documentElement);
let cleanup: () => void = () => {};
let seq = 0;
let previewSample: PreviewSample | undefined;

async function route(spinner = false) {
  const my = ++seq;
  cleanup();
  cleanup = () => {};
  const hash = location.hash || '#/';
  let done: () => void;
  if (hash.startsWith('#/settings')) done = settingsScreen(root, hash.split('/')[2]);
  else if (hash.startsWith('#/scan-queue')) done = await scanQueueScreen(root);
  else if (hash.startsWith('#/scan-complete')) done = await scanCompleteScreen(root);
  else if (hash.startsWith('#/page')) {
    const sample = previewSample;
    const readSample = sample && pendingPhoto === sample.photo ? async () => {
      if (spinner) await new Promise((resolve) => setTimeout(resolve, 3500));
      return sample.result;
    } : undefined;
    done = await reviewScreen(root, readSample);
  }
  else if (hash === '#/quotes' || hash === '#/tabs') done = await libraryScreen(root, undefined, 'tabs');
  else if (hash.startsWith('#/library')) done = await libraryScreen(root, hash.split('/')[2]);
  else done = await cameraScreen(root, previewSample);
  if (my === seq) cleanup = done; else done();
}

window.addEventListener('hashchange', () => void route());
window.addEventListener('popstate', () => void route());

// Development only: ?sample=<photo in testdata/private/full>&isbn=<isbn>
// runs a test photo through the page screen without a camera.
async function devSample() {
  const q = new URLSearchParams(location.search);
  const sample = q.get('sample');
  if (!import.meta.env.DEV || !sample) return false;
  const isbn = q.get('isbn');
  if (isbn) {
    let b = await getBook(isbn);
    if (!b) { const f = await lookup(isbn); if (f) { b = makeBook(isbn, f); await putBook(b); } }
    if (b) setBook(b);
  }
  if (!(await currentBook())) return false;
  const blob = await (await fetch(`/testdata/private/full/${sample}`)).blob();
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);
  setPendingPhoto({ data: im.data, width: im.width, height: im.height, channels: 4 });
  history.replaceState(null, '', location.pathname + '#/');
  go('#/page');
  return true;
}

if (!__PUBLIC__ && studioPreview) {
  previewSample = await (await import('./design-studio/sample')).loadPreviewSample();
  const sample = previewSample;
  setBook(sample.book);
  setPendingPhoto(sample.photo);

  window.addEventListener(previewCommand, async (event) => {
    const command = (event as CustomEvent<PreviewCommand>).detail;
    const motion = 'motion' in command ? command.motion : undefined;
    const hash = 'route' in command ? command.route : motion === 'toast' || motion === 'spinner' ? '#/page' : '#/';
    if (hash === '#/page') {
      if (!(await getBook(sample.book.isbn13))) await putBook(sample.book);
      setBook(sample.book);
      setPendingPhoto(sample.photo);
    }
    if (location.hash !== hash) history.replaceState(null, '', hash);
    const currentRoute = route(motion === 'spinner');
    if (motion === 'toast') toast(t('Saved'));
    await currentRoute;
    if (motion && location.hash === '#/') root.dispatchEvent(new CustomEvent('book-scan-camera-motion', { detail: motion }));
  });

  void route();
  window.parent.postMessage(previewReady, location.origin);
} else {
  if (__PUBLIC__) {
    try { await db(); } catch {
      root.textContent = t('Eton can’t save anything in this browser. Leave private browsing, or try another browser.');
      throw new Error('Storage unavailable');
    }
  }
  if (!(await devSample())) void route();

  // Anything saved while away from the Mac goes over as soon as it's reachable.
  void autoSync();
  window.addEventListener('online', () => void autoSync());

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
}

watchKeyboard();
