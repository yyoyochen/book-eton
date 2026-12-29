import type { RecordStage } from './scan-metrics';
import { studioPreview } from './preview-mode';
// Browser text reading with Tesseract, all files served from this site.
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import { ROMAN_CHARS, type Digits } from './pagenum';
import { linesFromTesseract, linesFromVision, type Ocr } from './pipeline';
import type { RGBA } from './vision/image';
import { scheduleScan } from './scan-scheduler';

let current: { lang: string; worker: Promise<Worker> } | null = null;

function workerFor(lang: string, onLoad?: () => void): Promise<Worker> {
  if (current?.lang === lang) return current.worker;
  current?.worker.then((w) => w.terminate()).catch(() => {});
  const base = new URL('tess/', document.baseURI).href;
  onLoad?.();
  const worker = createWorker(lang, OEM.LSTM_ONLY, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core/',
    langPath: base + 'lang',
    gzip: true,
  });
  current = { lang, worker };
  return worker;
}

/** Start loading the model early (e.g. while the owner frames the page). */
export const warmOcr = (lang: string) => { void scheduleScan(async () => { await workerFor(lang); }).catch(() => {}); };

export function browserOcr(lang: string, onLoad?: () => void): Ocr {
  return async (img: RGBA) => {
    const w = await workerFor(lang, onLoad);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    const r = await w.recognize(c, {}, { blocks: true });
    return linesFromTesseract(r.data.blocks, img.width, img.height);
  };
}

// A second reader that only knows digits, for page numbers: the main read
// garbles a lone short number in small type ("34" → "54", "224" → "-—.").
let digitWorker: Promise<Worker> | null = null;
let allowed = '0123456789';

export function browserDigits(): Digits {
  return async (img: RGBA, chars = '0123456789') => {
    digitWorker ??= (async () => {
      const base = new URL('tess/', document.baseURI).href;
      const w = await createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: base + 'worker.min.js', corePath: base + 'core/', langPath: base + 'lang', gzip: true,
      });
      await w.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: PSM.SINGLE_WORD });
      return w;
    })();
    const w = await digitWorker;
    // one worker, letters switched per call (reads run one at a time)
    if (chars !== allowed) {
      // a spaced-out roman numeral ("x l i") reads whole only in line mode
      await w.setParameters({ tessedit_char_whitelist: chars, tessedit_pageseg_mode: chars === ROMAN_CHARS ? PSM.SINGLE_LINE : PSM.SINGLE_WORD });
      allowed = chars;
    }
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    const r = await w.recognize(c);
    return { text: r.data.text.trim(), conf: r.data.confidence };
  };
}

// ---- the Mac's reader (macOS Vision), with the browser's own as the fallback

let macDownUntil = 0;       // after a failure, skip the Mac for a minute
/** Which reader did the pages since the last reset, and why the Mac wasn't used. */
export const readerUsed = { mac: 0, browser: 0, why: '' };
export const resetReaderUsed = () => { readerUsed.mac = 0; readerUsed.browser = 0; readerUsed.why = ''; };

async function macLines(img: RGBA, lang: string, record?: RecordStage): Promise<ReturnType<typeof linesFromVision> | null> {
  if (__PUBLIC__ || studioPreview) return null;
  if (Date.now() < macDownUntil) { readerUsed.why ||= 'Mac skipped after a failed try'; return null; }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const startEncode = performance.now();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
    record?.('macEncode', performance.now() - startEncode);
    if (!blob) { readerUsed.why = 'could not encode the image'; return null; }
    const startRequest = performance.now();
    let r: Response;
    try { r = await fetch(`/api/capture/ocr?lang=${encodeURIComponent(lang)}`, {
      method: 'POST', body: blob, signal: ctl.signal, headers: { 'Content-Type': 'image/jpeg' },
    }); } finally { record?.('macRequest', performance.now() - startRequest); }
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return Array.isArray(j.lines) ? linesFromVision(j.lines) : null;
  } catch (e) {
    readerUsed.why = ctl.signal.aborted ? 'Mac did not answer in 25 s' : (e as Error).message;
    macDownUntil = Date.now() + 60_000;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The Mac only: nothing when it can't be reached. For reads too slow to do on the phone. */
export const macOcr = (lang: string): Ocr => async (img) => await macLines(img, lang) ?? [];

/** Read with the Mac when the app is served from it and it answers; any
 *  failure falls back to the browser's Tesseract for that page. */
export function hybridOcr(lang: string, onLoad?: () => void, record?: RecordStage): Ocr {
  const local = browserOcr(lang, onLoad);
  return async (img: RGBA) => {
    const lines = __PUBLIC__ ? null : await macLines(img, lang, record);
    if (lines && lines.length) { readerUsed.mac++; return lines; }
    readerUsed.browser++;
    if (lines && !readerUsed.why) readerUsed.why = 'Mac found no text';
    const start = performance.now();
    try { return await local(img); } finally { record?.('browserOcr', performance.now() - start); }
  };
}
