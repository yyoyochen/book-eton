// Page numbers on the owner's own saved page photos (private, on the Mac only).
//   EVAL=1 npx vitest run test/eval.pages.test.ts            the Mac's reader
//   EVAL=1 ENGINE=tesseract npx vitest run test/eval.pages.test.ts
// The right answers are in testdata/private/saved-pages.json: {"<photo id>": page}.
import { describe, expect, it, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { linesFromTesseract, linesFromVision, processPage } from '../src/pipeline';
import type { RGBA } from '../src/vision/image';

const PHOTOS = new URL('../../../bookshelf/quotes/photos/', import.meta.url);
const TRUTH = new URL('../testdata/private/saved-pages.json', import.meta.url);
const on = !!process.env.EVAL && existsSync(TRUTH) && existsSync(PHOTOS);
const vision = process.env.ENGINE !== 'tesseract';

describe.skipIf(!on)(`page numbers on saved photos (${vision ? 'vision' : 'tesseract'})`, async () => {
  const truth: Record<string, number | string | null> = on ? JSON.parse(readFileSync(TRUTH, 'utf8')) : {};
  const nm = new URL('../node_modules/', import.meta.url).pathname;
  const reader = () => createWorker('eng', OEM.LSTM_ONLY, { langPath: nm + '@tesseract.js-data/eng/4.0.0_best_int', gzip: true, cachePath: '/tmp/flagscan-tess' });
  const main = on && !vision ? await reader() : null, digit = on ? await reader() : null;
  let allowed = '';
  const png = (img: RGBA) => jpeg.encode({ data: Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: img.width, height: img.height }, 92).data;
  afterAll(async () => { await main?.terminate(); await digit?.terminate(); });
  const rows: string[] = [];
  let right = 0, blank = 0, wrong = 0;
  for (const [id, want] of Object.entries(truth)) it(id, async () => {
    const raw = jpeg.decode(readFileSync(new URL(`${id}.jpg`, PHOTOS)), { useTArray: true, maxMemoryUsageInMB: 1024 });
    const read = async (img: RGBA) => {
      if (vision) {
        const tmp = join(tmpdir(), `bookish-pages-${process.pid}.jpg`);
        writeFileSync(tmp, png(img));
        return linesFromVision(JSON.parse(execFileSync(new URL('../../../bookshelf/shelf/tools/bin/vision_lines', import.meta.url).pathname, [tmp, 'en-US'], { maxBuffer: 1 << 28 }).toString()));
      }
      return linesFromTesseract((await main!.recognize(png(img), {}, { blocks: true })).data.blocks, img.width, img.height);
    };
    const res = await processPage({ data: raw.data as never, width: raw.width, height: raw.height, channels: 4 }, read, undefined, async (img, chars = '0123456789') => {
      if (chars !== allowed) { await digit!.setParameters({ tessedit_char_whitelist: chars, tessedit_pageseg_mode: chars === '0123456789' ? PSM.SINGLE_WORD : PSM.SINGLE_LINE }); allowed = chars; }
      const r = await digit!.recognize(png(img));
      return { text: r.data.text, conf: r.data.confidence };
    }, { wholeRead: vision ? read : undefined });
    const got = res.targets.length ? res.targets[0].page : res.page;
    if (got === want) right++; else if (got === null) blank++; else wrong++;
    rows.push(`${got === want ? '✓' : got === null ? '–' : '✗'} ${id} want ${want} got ${got}  tabs ${res.targets.length} turned ${res.quarter}`);
  }, 120_000);
  it('reads nearly all of them', () => {
    // ids and numbers only, never page text
    if (on) writeFileSync(new URL(`../testdata/private/scorecard/pages-${vision ? 'vision' : 'tesseract'}.txt`, import.meta.url), rows.join('\n') + `\nright ${right}, blank ${blank}, wrong ${wrong}\n`);
    expect(wrong).toBeLessThanOrEqual(vision ? 0 : 1);
    expect(right).toBeGreaterThanOrEqual(vision ? 19 : 13);
  });
});
