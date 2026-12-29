// End-to-end on the owner's audited photos with the same OCR the phone uses
// (Tesseract). Slow, so opt-in:  EVAL=1 npx vitest run test/eval.photos.test.ts
// ENGINE=vision reads with the Mac's Vision helper instead, as the app does when
// it is served from the Mac (page numbers still use the digit reader).
// SUMMARY_ONLY=1 prints numbers only. Every run writes numbers and file names,
// never page text, to testdata/private/scorecard/text-<engine>.json.
//
// Two separate scores per truth passage:
//   reading: character and word error rate of the text read over the same span
//   passage: word F1 of the passage the app proposed (0 when no target)
import type { Pixels } from '../src/vision/flags';
import { correctPage } from '../src/vision/page-correction';
import { checkPhoto } from '../src/vision/photo-check';
import { describe, expect, it, afterAll } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { processPage, linesFromTesseract, linesFromVision } from '../src/pipeline';
import { pairOneToOne, passageF1, readingErrors, suspiciousReasons, type Errors } from './text-metrics';

const DIR = new URL('../testdata/private/', import.meta.url);
const round = (n: number) => Math.round(n * 10000) / 10000;
const on = !!process.env.EVAL && existsSync(new URL('verdicts.json', DIR));

const ENGINE = process.env.ENGINE === 'vision' ? 'vision' : 'tesseract';

// Set just past what was measured on 2026-12-28 with the app's own crop, so a regression fails. Error
// rates may not rise above these, F1 and counts may not fall below them. Tighten
// them when a change improves a number. Per flag: [worst CER, worst WER, lowest F1].
const LIMITS: Record<'tesseract' | 'vision', { cer: number; wer: number; f1: number; missed: number; extra: number; unverified: number; pages: number; flags: Record<string, [number, number, number]> }> = {
  tesseract: {
    cer: 0.040, wer: 0.096, f1: 0.77, missed: 0, extra: 0, unverified: 1, pages: 9,
    flags: {
      '20261207_012252.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012303.jpg#1': [0.061, 0.152, 0.00],
      '20261207_012308.jpg#1': [0.030, 0.082, 0.92],
      '20261207_012310.jpg#1': [0.040, 0.076, 0.96],
      '20261207_012319.jpg#1': [0.060, 0.244, 0.43],
      '20261207_012327.jpg#1': [0.038, 0.076, 0.92],
      '20261207_012327.jpg#2': [0.012, 0.033, 0.97],
      '20261207_012338.jpg#1': [0.034, 0.064, 0.94],
      '20261207_012338.jpg#2': [0.092, 0.185, 0.84],
    },
  },
  vision: {
    cer: 0.003, wer: 0.003, f1: 0.87, missed: 0, extra: 0, unverified: 1, pages: 10,
    flags: {
      '20261207_012252.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012303.jpg#1': [0.004, 0.009, 0.43],
      '20261207_012308.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012310.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012319.jpg#1': [0.004, 0.009, 0.48],
      '20261207_012327.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012327.jpg#2': [0.004, 0.009, 0.99],
      '20261207_012338.jpg#1': [0.004, 0.009, 0.99],
      '20261207_012338.jpg#2': [0.004, 0.009, 0.99],
    },
  },
};

describe.skipIf(!on)(`pipeline on audited photos (${ENGINE})`, async () => {
  const ver = on ? JSON.parse(readFileSync(new URL('verdicts.json', DIR), 'utf8')).flags : {};
  const nm = new URL('../node_modules/', import.meta.url).pathname;
  const worker = on ? await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: nm + '@tesseract.js-data/eng/4.0.0_best_int', gzip: true, cachePath: '/tmp/flagscan-tess',
  }) : null;
  // the page-number reader: same model, digits only, one word at a time
  const digitWorker = on ? await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: nm + '@tesseract.js-data/eng/4.0.0_best_int', gzip: true, cachePath: '/tmp/flagscan-tess',
  }) : null;
  await digitWorker?.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: PSM.SINGLE_WORD });
  let allowed = '0123456789';
  const digits = async (img: { data: Uint8ClampedArray; width: number; height: number }, chars = '0123456789') => {
    if (chars !== allowed) { await digitWorker!.setParameters({ tessedit_char_whitelist: chars, tessedit_pageseg_mode: chars === '0123456789' ? PSM.SINGLE_WORD : PSM.SINGLE_LINE }); allowed = chars; }
    const png = jpeg.encode({ data: Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), width: img.width, height: img.height }, 95).data;
    const r = await digitWorker!.recognize(png);
    if (process.env.PDEBUG) console.log("  digits", img.width + "x" + img.height, JSON.stringify(r.data.text.trim()), Math.round(r.data.confidence));
    return { text: r.data.text, conf: r.data.confidence };
  };
  const truth = on && existsSync(new URL('pages.json', DIR)) ? JSON.parse(readFileSync(new URL('pages.json', DIR), 'utf8')) : {};
  let pagesRight = 0, pagesAll = 0, targetCount = 0, linkedCount = 0, totalMs = 0;
  let extraTargets = 0, unverifiedTargets = 0;
  type Scored = { key: string; target: number | null; cer: Errors; wer: Errors; f1: number; suspicious: string[] };
  const scored: Scored[] = [];
  const perPhoto: { file: string; ms: number; ocrConf: number; targets: number }[] = [];
  afterAll(async () => { await worker?.terminate(); await digitWorker?.terminate(); });
  const rows: string[] = [];
  const files = on ? readdirSync(new URL('full/', DIR)).filter((f) => f.endsWith('.jpg')).sort() : [];
  for (const file of files) {
    it(file, async () => {
      const raw = jpeg.decode(readFileSync(new URL('full/' + file, DIR)), { useTArray: true, maxMemoryUsageInMB: 1024 });
      const t0 = performance.now();
      // trimmed the way the app trims a new photo
      const whole: Pixels = { data: raw.data, width: raw.width, height: raw.height, channels: 4 };
      const { corners } = checkPhoto(whole);
      const res = await processPage(corners ? correctPage(whole, { quarter: 0, corners }) : whole, async (img) => {
        const png = jpeg.encode({ data: Buffer.from(img.data.buffer), width: img.width, height: img.height }, 92).data;
        if (process.env.DUMP) { mkdirSync(new URL('debug/', DIR), { recursive: true }); writeFileSync(new URL(`debug/${file}-${img.width}.jpg`, DIR), png); }
        if (process.env.ENGINE === 'vision') {
          const tmp = join(tmpdir(), `flagscan-vision-${process.pid}.jpg`);
          writeFileSync(tmp, png);
          const out = execFileSync(new URL('../../../bookshelf/shelf/tools/bin/vision_lines', import.meta.url).pathname, [tmp, 'en-US'], { maxBuffer: 1 << 28 });
          return linesFromVision(JSON.parse(out.toString()));
        }
        const r = await worker!.recognize(png, {}, { blocks: true });
        return linesFromTesseract(r.data.blocks, img.width, img.height);
      }, undefined, digits, { maxDimension: Number(process.env.OCR_SIZE || 2400) });
      const ms = performance.now() - t0;
      totalMs += ms;
      perPhoto.push({ file, ms: Math.round(ms), ocrConf: round(res.ocrConf), targets: res.targets.length });

      // truth passages for this photo, keyed <file>#n
      const mine = Object.entries<any>(ver).filter(([k]) => k.startsWith(file + '#'))
        .sort(([a], [b]) => Number(a.split('#')[1]) - Number(b.split('#')[1]));
      const f1s = mine.map(([, v]) => res.targets.map((t) => passageF1(t.proposal?.text ?? '', v.text)));
      const pairs = pairOneToOne(f1s, mine.length, res.targets.length);
      mine.forEach(([key, v], i) => {
        const k = pairs[i];
        scored.push({ key, target: k === null ? null : k + 1, ...readingErrors(v.text, res.lines),
          f1: k === null ? 0 : f1s[i][k], suspicious: suspiciousReasons(v.text) });
      });
      const spare = res.targets.length - pairs.filter((k) => k !== null).length;
      if (mine.length) extraTargets += spare; else unverifiedTargets += spare;

      res.targets.forEach((t, k) => {
        targetCount++; if (t.lineIdx !== null) linkedCount++;
        const id = `${file}#${k + 1}`;
        const prop = t.proposal?.text ?? '';
        const s = scored.find((x) => x.key.startsWith(file + '#') && x.target === k + 1);
        let line = 'no line';
        if (t.lineIdx !== null) line = res.lines[t.lineIdx].text;
        const want: (number | string)[] | undefined = truth[file];
        if (want) { pagesAll++; if (want.includes(t.page as never)) pagesRight++; }
        rows.push(`${id.padEnd(24)} ${(ms / 1000).toFixed(1)}s conf ${res.ocrConf.toFixed(2)} page ${t.page}${want ? (want.includes(t.page as never) ? ' ✓' : ` ✗ want ${want.join('/')}`) : ''}  ${s ? `CER ${s.cer.rate.toFixed(3)} WER ${s.wer.rate.toFixed(3)} F1 ${s.f1.toFixed(2)} (vs ${s.key.split('#')[1]})` : 'no truth'}\n   line: ${line}\n   prop: ${prop.slice(0, 160)}`);
      });
      expect(res.targets.length).toBeGreaterThan(0);
    }, 120_000);
  }

  it('writes the summary and holds the measured limits', () => {
    const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
    const pooled = (xs: Errors[]) => xs.reduce((n, e) => n + e.edits, 0) / Math.max(1, xs.reduce((n, e) => n + e.length, 0));
    const suspect = scored.filter((s) => s.suspicious.length);
    const summary = {
      engine: ENGINE,
      measuredAt: new Date().toISOString(),
      maxDimension: Number(process.env.OCR_SIZE || 2400),
      photos: files.length,
      totalMs: Math.round(totalMs),
      truthFlags: scored.length,
      targets: targetCount,
      linked: linkedCount,
      pairedTargets: scored.filter((s) => s.target !== null).length,
      missedTruth: scored.filter((s) => s.target === null).length,
      extraTargets,
      unverifiedTargets,
      reading: {
        meanCer: round(mean(scored.map((s) => s.cer.rate))), pooledCer: round(pooled(scored.map((s) => s.cer))),
        meanWer: round(mean(scored.map((s) => s.wer.rate))), pooledWer: round(pooled(scored.map((s) => s.wer))),
      },
      passage: { meanF1: round(mean(scored.map((s) => s.f1))), exact: scored.filter((s) => s.f1 >= 0.999).length },
      pages: { right: pagesRight, total: pagesAll },
      truthCheck: { suspicious: suspect.length, which: suspect.map((s) => ({ key: s.key, reasons: s.suspicious })) },
      flags: scored.map((s) => ({ key: s.key, target: s.target, cer: round(s.cer.rate), wer: round(s.wer.rate), f1: round(s.f1) })),
      perPhoto,
    };
    mkdirSync(new URL('scorecard/', DIR), { recursive: true });
    writeFileSync(new URL(`scorecard/text-${ENGINE}.json`, DIR), JSON.stringify(summary, null, 2) + '\n');
    if (process.env.SUMMARY_ONLY) console.log(JSON.stringify(summary));
    else console.log('\n' + rows.join('\n') + `\n\n${ENGINE}: CER ${summary.reading.meanCer} WER ${summary.reading.meanWer} F1 ${summary.passage.meanF1} missed ${summary.missedTruth} pages ${pagesRight}/${pagesAll} suspicious truth ${suspect.length}`);

    // the limits belong to the default OCR size
    if (process.env.OCR_SIZE) return;
    const limit = LIMITS[ENGINE];
    expect.soft(summary.reading.meanCer, 'mean character error rate').toBeLessThanOrEqual(limit.cer);
    expect.soft(summary.reading.meanWer, 'mean word error rate').toBeLessThanOrEqual(limit.wer);
    expect.soft(summary.passage.meanF1, 'mean passage F1').toBeGreaterThanOrEqual(limit.f1);
    expect.soft(summary.missedTruth, 'truth flags with no target').toBeLessThanOrEqual(limit.missed);
    expect.soft(pagesRight, 'page numbers right').toBeGreaterThanOrEqual(limit.pages);
    expect.soft(extraTargets, 'targets beyond the truth on checked photos').toBeLessThanOrEqual(limit.extra);
    expect.soft(unverifiedTargets, 'targets on photos with no truth').toBeLessThanOrEqual(limit.unverified);
    for (const [key, [cer, wer, f1]] of Object.entries(limit.flags)) {
      const s = scored.find((x) => x.key === key);
      expect.soft(s, `${key} was scored`).toBeDefined();
      if (!s) continue;
      expect.soft(s.cer.rate, `${key} CER`).toBeLessThanOrEqual(cer);
      expect.soft(s.wer.rate, `${key} WER`).toBeLessThanOrEqual(wer);
      expect.soft(s.f1, `${key} F1`).toBeGreaterThanOrEqual(f1);
    }
  });
});
