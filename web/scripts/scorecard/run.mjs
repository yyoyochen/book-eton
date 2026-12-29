// Screen scorecard: drives the dev server (demo mode, the owner's real library)
// at phone size, saves a PNG of every screen in light and dark, and measures it.
//   npm run scorecard
// Output goes to testdata/private/scorecard/<timestamp>/ (never committed).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { measure } from './measure.mjs';
import { table } from './table.mjs';

const axeSource = createRequire(import.meta.url)('axe-core').source;
const WEB = join(import.meta.dirname, '..', '..');
const PORT = Number(process.env.SCORECARD_PORT) || 5260;
const BASE = `http://127.0.0.1:${PORT}/`;
const BOOK = '9781787634114';
const VIEWPORT = { width: 390, height: 844 };
const started = Date.now();

// ---- the dev server: use the one running, else start one and stop only that
async function demoData() {
  try {
    const r = await fetch(BASE + '__demo/data.json', { signal: AbortSignal.timeout(4000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
let server = null;
const stopServer = () => { server?.kill(); server = null; };
process.on('SIGINT', () => { stopServer(); process.exit(130); });
let data = await demoData();
if (!data) {
  execFileSync(process.execPath, ['scripts/copy-tess.mjs'], { cwd: WEB });
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: WEB, stdio: 'ignore' });
  for (let i = 0; i < 60 && !data && server.exitCode === null; i++) { await new Promise((ok) => setTimeout(ok, 500)); data = await demoData(); }
}
if (!data?.books?.length) { stopServer(); console.error(`No demo data at ${BASE}: is something else on port ${PORT}?`); process.exit(2); }

// ---- output folder, only if git will ignore it
const stamp = new Date(started - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
const OUT = join(WEB, 'testdata/private/scorecard', stamp);
try { execFileSync('git', ['check-ignore', '-q', relative(WEB, join(OUT, 'report.json'))], { cwd: WEB }); }
catch { stopServer(); console.error(`${OUT} is not ignored by git; not writing real library screenshots there.`); process.exit(2); }
mkdirSync(OUT, { recursive: true });

// ---- a browser already on this Mac (nothing is downloaded)
function launchOptions() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const builds = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const build of builds) for (const dir of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64']) {
    const path = join(cache, build, dir, 'chrome-headless-shell');
    if (existsSync(path)) return { executablePath: path };
  }
  return { channel: 'chrome' };
}

const screens = {};
const consoleErrors = [];
const failures = [];
const notes = [];

async function session(theme, label, run) {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
  // the Mac's API is not part of the measurement: always answer as if it is away
  await context.route((url) => url.pathname.startsWith('/api/'), (route) => route.fulfill({ status: 502, body: '' }));
  // no hot reload half way through a run while files are being edited
  await context.routeWebSocket(/.*/, () => {});
  // the one-time "press and hold" hint would otherwise come and go over the library
  await context.addInitScript(() => {
    if (!localStorage.getItem('flagscan.preferences')) localStorage.setItem('flagscan.preferences', JSON.stringify({ holdHintSeen: true }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  let where = `${label}/start`;
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/status of 502/.test(m.text()) && new URL(m.location().url || BASE).pathname.startsWith('/api/')) return;
    consoleErrors.push({ where, text: m.text().slice(0, 300), url: m.location().url });
  });
  page.on('pageerror', (e) => consoleErrors.push({ where, text: String(e).slice(0, 300) }));
  page.on('dialog', (d) => { notes.push(`${where}: a native ${d.type()} dialog opened (accepted)`); void d.accept(); });

  const go = (hash) => page.evaluate((h) => { history.pushState(null, '', h); window.dispatchEvent(new HashChangeEvent('hashchange')); }, hash);
  const settle = async (ms = 700) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((i) => {
      const r = i.getBoundingClientRect();
      return i.complete || r.top > innerHeight || r.bottom < 0 || !r.width;
    }), null, { timeout: 15_000 }).catch(() => notes.push(`${where}: some pictures were still loading`));
    await page.waitForTimeout(ms);
  };
  const capture = async (screen, ms) => {
    const key = `${screen}/${theme}`;
    where = key;
    await settle(ms);
    const applied = await page.evaluate(() => document.documentElement.dataset.theme);
    if (applied !== theme) throw new Error(`theme is ${applied}, wanted ${theme}`);
    await page.screenshot({ path: join(OUT, `${screen}-${theme}.png`) });
    const m = await page.evaluate(measure);
    if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axeSource });
    const axe = await page.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ['violations', 'incomplete'] });
      const pick = (v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, where: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) });
      return {
        violations: r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map(pick),
        contrastUnknown: r.incomplete.filter((v) => v.id === 'color-contrast').reduce((n, v) => n + v.nodes.length, 0),
      };
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    screens[key] = { ...m, axe: axe.violations, contrastUnknown: axe.contrastUnknown };
  };
  const setTheme = async () => {
    await go('#/settings');
    await page.getByRole('group', { name: 'Appearance' }).getByRole('button', { name: theme === 'dark' ? 'Dark' : 'Light' }).click();
  };
  const camera = async () => {
    await go('#/');
    await page.locator('.shutter').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  };

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.locator('.camera').waitFor();          // demo data is seeded before the first screen
    await setTheme();
    await run({ page, go, capture, camera });
  } catch (e) {
    failures.push({ where, error: String(e.message ?? e).split('\n')[0] });
    await page.screenshot({ path: join(OUT, `failed-${label}-${theme}.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
}

const runs = {
  camera: async ({ page, capture, camera }) => {
    await camera();
    await capture('camera-book', 2000);            // time for the live flag marks
    await page.getByRole('button', { name: 'Stop saving to this book', exact: true }).click();
    await page.locator('.book-chip').waitFor({ state: 'hidden' });
    await capture('camera-no-book', 1000);
  },
  browse: async ({ page, go, capture }) => {
    await capture('settings');                     // already there after setting the theme
    await go('#/library');
    await page.locator('.books li').first().waitFor();
    await page.locator('[aria-label=Eton]').waitFor();
    await capture('library', 1200);
    const search = page.locator('.search-dock input[type=search]');
    await search.fill('zzqqxxv');
    await search.blur();
    await page.getByText('No books match').waitFor();
    await capture('library-no-match');
    await search.fill('');
    await search.blur();
    await go('#/quotes');
    await page.locator('.quote-group').first().waitFor();
    await page.locator('[aria-label=Eton]').waitFor();
    await capture('quotes', 1200);
    await go(`#/library/${BOOK}`);
    await page.locator('.book-page [aria-label=Eton]').waitFor();
    await capture('book', 2000);
  },
  flow: async ({ page, go, capture, camera }) => {
    await camera();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Read page', exact: true }).click();
    await page.getByRole('button', { name: 'Review 1 photo' }).click();
    await page.locator('.queue-tile').waitFor();
    await capture('scan-queue');
    await page.getByRole('button', { name: 'Start review' }).click();
    await page.locator('.quote-mark').waitFor({ timeout: 90_000 });
    await capture('review', 1000);
    await page.getByRole('button', { name: 'Whole page' }).click();
    await capture('review-whole-page', 600);
    await page.getByRole('button', { name: 'Back to quote' }).click();
    for (let i = 0; i < 12 && !page.url().includes('scan-complete'); i++) {
      const before = await page.locator('.quote-scroll').innerText().catch(() => '');
      await page.locator('.review-main').click();
      await page.waitForFunction((t) => location.hash.includes('scan-complete') || document.querySelector('.quote-scroll')?.innerText !== t, before, { timeout: 8000 });
    }
    await page.locator('.complete-list li').first().waitFor();
    await capture('finished');
  },
};

const browser = await chromium.launch({ ...launchOptions(), args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  await Promise.all(['light', 'dark'].flatMap((theme) => Object.entries(runs).map(([label, run]) => session(theme, label, run))));
} finally {
  await browser.close();
  stopServer();
}

// ---- Eton's resting place must not move between these three
const eton = {};
for (const theme of ['light', 'dark']) {
  const rects = Object.fromEntries(['library', 'library-no-match', 'quotes', 'book'].map((s) => [s, screens[`${s}/${theme}`]?.eton ?? null]));
  const three = ['library', 'quotes', 'book'].map((s) => JSON.stringify(rects[s]));
  eton[theme] = { identical: rects.library !== null && new Set(three).size === 1,
    noMatchSame: JSON.stringify(rects['library-no-match']) === three[0], rects };
}

// ---- native confirm()/alert() left in the source
function nativeDialogs(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) nativeDialogs(path, out);
    else if (/\.(ts|js|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      const code = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      const n = code.match(/(^|[^\w.$])(?:(?:window|globalThis)\.)?(?:confirm|alert)\s*\(/gm)?.length ?? 0;
      if (n) out.push({ file: relative(WEB, path), count: n });
    }
  }
  return out;
}
const files = nativeDialogs(join(WEB, 'src'));

const report = {
  measuredAt: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000),
  base: BASE, viewport: { ...VIEWPORT, deviceScaleFactor: 2 }, books: data.books.length,
  screens: Object.fromEntries(Object.entries(screens).sort()),
  eton, nativeDialogs: { count: files.reduce((n, f) => n + f.count, 0), files },
  consoleErrors, failures, notes,
};
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(table(report));
console.log(`\n${report.seconds}s  ${OUT}`);
if (failures.length || consoleErrors.length) process.exitCode = 1;
