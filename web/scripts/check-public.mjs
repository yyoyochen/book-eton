// Checks the public build against docs/public-pwa-success.md: npm run build:public && npm run check:public
// Serves web/dist-public itself; book lookups are answered by stand-ins, so no network is needed.
// The scan checks use a page photo from testdata/private (never committed); without one they are SKIPPED.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { extname, join, normalize, relative } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

const WEB = join(import.meta.dirname, '..'), DIST = join(WEB, 'dist-public'), OUT = join(WEB, 'testdata/private/public-check/');
const PHOTO = join(WEB, 'testdata/private/full/20261207_012327.jpg');
const ISBN = '9781787634114';
const results = new Map();
const check = (id, what, ok, detail = '') => {
  const r = results.get(id) ?? { fails: [], passes: 0, skipped: [] };
  if (ok === 'skip') r.skipped.push(what); else if (ok) r.passes++; else r.fails.push(what + (detail ? ' — ' + detail : ''));
  results.set(id, r);
};
mkdirSync(OUT, { recursive: true });
const walkFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkFiles(join(dir, e.name)) : [join(dir, e.name)]);
const built = walkFiles(DIST).map((f) => relative(DIST, f));

// ---- S1, S2, S10, S13: what is in the folder
const banned = /\/api\/|(your|my|the) Mac\b|Sync now|Bookshelf|Tailscale|127\.0\.0\.1|localhost:(5260|842\d)|\/Users\/|googleapis/i;
// The builder's own account name must not ship either.
const owner = userInfo().username.toLowerCase();
for (const f of built.filter((f) => /\.(js|css|html|json|txt|webmanifest)$/.test(f) && !f.startsWith('tess/'))) {
  const text = readFileSync(join(DIST, f), 'utf8'), hit = text.match(banned)?.[0] ?? (text.toLowerCase().includes(owner) ? 'account name' : '');
  check('S1', f, !hit, hit);
}
const pages = built.filter((f) => f.endsWith('.html')).sort();
check('S2', 'only the app and its two text pages', pages.join() === 'credits.html,index.html,privacy.html', pages.join());
check('S2', 'no test or private data', !built.some((f) => /testdata|__demo|private/.test(f)));
const notices = existsSync(join(DIST, 'third-party-notices.txt')) ? readFileSync(join(DIST, 'third-party-notices.txt'), 'utf8') : '';
const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'));
for (const name of Object.keys(pkg.dependencies).filter((n) => !n.startsWith('@tesseract.js-data'))) check('S10', name, notices.includes(name + ' '), 'not in third-party-notices.txt');
const precache = JSON.parse(readFileSync(join(DIST, 'precache.json'), 'utf8'));
const installBytes = precache.reduce((n, f) => n + statSync(join(DIST, f)).size, 0);
check('S13', `install downloads ${(installBytes / 1e6).toFixed(2)} MB`, installBytes <= 3e6);

// ---- a plain static host
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.gz': 'application/octet-stream' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const cache = homedir() + '/Library/Caches/ms-playwright/';
const shell = readdirSync(cache).filter((x) => x.startsWith('chromium_headless_shell')).sort().pop();
const browser = await chromium.launch({ executablePath: `${cache}${shell}/chrome-headless-shell-mac-arm64/chrome-headless-shell` });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });

const outside = new Set(), errors = [];
let online = true;
context.on('request', (r) => {
  const u = new URL(r.url());
  if (u.protocol === 'data:' || u.protocol === 'blob:') return;
  if (u.origin !== ORIGIN) outside.add(u.host);
  else if (u.pathname.startsWith('/api/')) outside.add('/api/ ' + u.pathname);
});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
await context.route((u) => u.host === 'openlibrary.org', (route) => {
  if (!online) return route.abort();
  const path = new URL(route.request().url()).pathname;
  const headers = { 'access-control-allow-origin': '*' };
  if (path === `/isbn/${ISBN}.json`) return route.fulfill({ headers, json: { title: 'A Sample Book', authors: [{ key: '/authors/OL1A' }], covers: [1] } });
  if (path === '/authors/OL1A.json') return route.fulfill({ headers, json: { name: 'Sample Author' } });
  if (path === '/search.json') return route.fulfill({ headers, json: { docs: [{ title: 'Another Story', author_name: ['Some Writer'], isbn: ['9780306406157'], cover_i: 2 }] } });
  return route.fulfill({ status: 404, headers, json: {} });
});
await context.route((u) => u.host === 'covers.openlibrary.org', (route) => online ? route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }) : route.abort());
await context.addInitScript(() => addEventListener('securitypolicyviolation', (e) => console.error('CSP blocked', e.violatedDirective, e.blockedURI)));

const page = await context.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(String(e)));
// a refused request while offline is expected; anything else on the console counts
page.on('console', (m) => { if (m.type() === 'error' && (online || !/Failed to load resource|ERR_/.test(m.text()))) errors.push(m.text()); });

const wait = (ms) => page.waitForTimeout(ms);
const btn = (name) => page.getByRole('button', { name, exact: true });
const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await wait(600); };
const stored = () => page.evaluate(async () => {
  const open = (name) => new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); });
  const all = (db, store) => new Promise((ok) => { if (!db.objectStoreNames.contains(store)) return ok([]); const g = db.transaction(store).objectStore(store).getAll(); g.onsuccess = () => ok(g.result); });
  const main = await open('flagscan'), queue = await open('book-scan-queue');
  const books = await all(main, 'books'), passages = await all(main, 'passages'), photos = await all(main, 'photos'), scans = await all(queue, 'scans');
  main.close(); queue.close();
  return { books: books.map((b) => [b.isbn13, b.title, b.author]), passages: passages.map((p) => [p.id, p.quote, p.page, !!p.favorite]),
    photos: photos.map((p) => [p.id, p.blob.size]), scans: scans.length, keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)] };
});

/** Draws the ISBN as an EAN-13 barcode, so a book can be added the way a person would, without a camera. */
const barcode = async (isbn) => Buffer.from((await page.evaluate((code) => {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const R = L.map((s) => [...s].map((c) => c === '1' ? '0' : '1').join('')), G = R.map((s) => [...s].reverse().join(''));
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][+code[0]];
  const bits = '101' + [...code.slice(1, 7)].map((d, i) => (parity[i] === 'L' ? L : G)[+d]).join('') + '01010' + [...code.slice(7)].map((d) => R[+d]).join('') + '101';
  const c = document.createElement('canvas'); c.width = (bits.length + 22) * 4; c.height = 300;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
  [...bits].forEach((b, i) => { if (b === '1') x.fillRect((i + 11) * 4, 40, 4, 220); });
  return c.toDataURL('image/png');
}, isbn)).split(',')[1], 'base64');

const axe = readFileSync(join(WEB, 'node_modules/axe-core/axe.min.js'), 'utf8');
async function audit(screen) {
  await page.evaluate(axe);
  await wait(400);                                   // let transitions settle before measuring contrast
  const found = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length}: ${v.nodes[0].target.join(' ')})`));
  check('S11', screen, !found.length, found.join('; '));
}

async function scanPage() {
  await go('#/');
  if (await btn('Choose a book').isVisible()) {
    await btn('Choose a book').click();
    await page.locator('.book-pick').first().click();
  }
  await page.locator('input[type=file]').first().setInputFiles(PHOTO);
  await page.locator('.scan-queue-button').waitFor({ timeout: 60000 });
  await page.locator('.scan-queue-button').click();
  await btn('Start review').or(btn('Continue review')).click();
  await page.locator('.quote-mark').waitFor({ timeout: 120000 });
}

async function step(id, what, run) {
  try { await run(); } catch (e) {
    check(id, what, false, String(e).split('\n')[0]);
    await page.screenshot({ path: `${OUT}${id}-stopped.png` }).catch(() => {});
  }
}

const hasPhoto = existsSync(PHOTO);
const screens = [['camera', '#/'], ['library', '#/library'], ['book', `#/library/${ISBN}`], ['quotes', '#/quotes'], ['settings', '#/settings']];

// ---- the examples, as a new visitor
await step('S15', 'examples', async () => {
  const fresh = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  const p = await fresh.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(ORIGIN + '/#/library');
  const button = (name) => p.getByRole('button', { name, exact: true });
  await button('Try an example').waitFor(); await p.screenshot({ path: `${OUT}example-start.png` });
  await button('Try an example').click(); await p.locator('.books img').nth(2).waitFor(); await p.waitForTimeout(500);
  check('S15', 'three books with covers', (await p.locator('.books img').evaluateAll((x) => x.filter((i) => i.naturalWidth > 1).length)) === 3);
  await p.screenshot({ path: `${OUT}example-library.png` });
  await p.evaluate(axe);
  const bad = await p.evaluate(async () => (await window.axe.run(document)).violations.filter((v) => /serious|critical/.test(v.impact)).map((v) => v.id + ' ' + v.nodes[0].target));
  check('S11', 'library with examples', !bad.length, bad.join('; '));
  await p.locator('.book-row').first().click(); await p.locator('.book-note').first().waitFor(); await p.waitForTimeout(900);
  check('S15', 'a quote says its chapter', (await p.innerText('body')).includes('Chapter VI'));
  await p.screenshot({ path: `${OUT}example-book.png` });
  await p.evaluate(() => { location.hash = '#/library/example-meditations'; }); await p.waitForTimeout(1200);
  await p.locator('.book-note').first().scrollIntoViewIfNeeded(); await p.evaluate(() => scrollTo(0, 420)); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}example-meditations.png` });
  await p.evaluate(() => { location.hash = '#/settings'; });
  let saved = false; p.on('download', () => { saved = true; });
  await button('Export everything').click(); await p.waitForTimeout(1200);
  check('S15', 'examples alone make no backup', !saved);
  await p.evaluate(() => { location.hash = '#/library'; });
  await button('Remove examples').click(); await button('Try an example').waitFor();
  check('S15', 'removed in one tap', (await p.locator('.book-row').count()) === 0);
  await fresh.close();
  check('S15', 'no errors', !errors.length, errors.join('; '));
});

await step('S3', 'first visit', async () => {
  await page.goto(ORIGIN + '/');
  await page.locator('.camera').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  check('S12', 'service worker takes control', true);
  await audit('camera, first visit'); await page.screenshot({ path: OUT + 'first-visit.png' });
  await go('#/library'); await audit('library, empty'); await page.screenshot({ path: OUT + 'library-empty.png' });
  await go('#/quotes'); await audit('quotes, empty');
});

await step('S5', 'add a book from its barcode', async () => {
  await go('#/');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'barcode.png', mimeType: 'image/png', buffer: await barcode(ISBN) });
  await page.locator('.book-chip:not([hidden])').waitFor();
  check('S5', 'book added from a barcode picture', (await stored()).books.length === 1);
});

await step('S5', 'add a book by searching its name', async () => {
  await go('#/library');
  await page.locator('input[type=search]').fill('another story');
  await page.getByText('Found online').waitFor();
  await audit('library search results');
  await page.locator('.catalog .book-pick').first().click();
  await wait(1200);
  check('S5', 'book added from a search', (await stored()).books.length === 2);
});

if (!hasPhoto) check('S5', 'scan a page: no test photo on this machine', 'skip');
else await step('S5', 'scan a page', async () => {
  await scanPage();
  await audit('review'); await page.screenshot({ path: OUT + 'review.png' });
  await page.locator('.review-main').click();
  await page.waitForFunction(() => !!document.querySelector('.flag-tab.saved, .complete'));
  await wait(800);
  check('S5', 'quote saved with its page photo', (await stored()).passages.length === 1 && (await stored()).photos.length === 1);
  await go('#/quotes'); await page.locator('.note-open').first().click(); await btn('Favorite').click(); await wait(400);
  check('S7', 'favourite set', (await stored()).passages[0][3] === true);
});

for (const theme of ['light', 'dark']) await step('S11', theme, async () => {
  await page.evaluate((v) => localStorage.setItem('flagscan.preferences', JSON.stringify({ appearance: v, holdHintSeen: true })), theme);
  await page.reload(); await wait(800);
  for (const [name, hash] of screens) {
    await go(hash); await audit(`${name}, ${theme}`);
    await page.screenshot({ path: `${OUT}${name}-${theme}.png`, fullPage: name === 'settings' });
  }
});

await step('S9', 'policy pages', async () => {
  for (const [name, words] of [['Privacy policy', ['Open Library', 'Internet Archive']], ['Credits and licences', ['Open Library', 'Tesseract']]]) {
    await go('#/settings');
    await page.locator('.settings summary', { hasText: 'Privacy' }).click();
    await page.getByRole('link', { name }).click();
    await page.locator('main h1').waitFor();
    const text = await page.locator('main').innerText();
    check('S9', name, words.every((w) => text.includes(w)));
    await audit(name);
    await page.goto(ORIGIN + '/'); await wait(600);
  }
});

let before;
await step('S7', 'export, erase, restore', async () => {
  before = await stored();
  await go('#/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), btn('Export everything').click()]);
  const file = OUT + 'backup.zip';
  await download.saveAs(file);
  const zip = unzipSync(readFileSync(file)), data = JSON.parse(strFromU8(zip['backup.json']));
  check('S7', 'export holds every record', data.books.length === before.books.length && data.passages.length === before.passages.length);
  check('S7', 'export is named for the app', download.suggestedFilename().startsWith('eton-backup-'), download.suggestedFilename());

  await btn('Erase everything').click();
  await Promise.all([page.waitForEvent('load'), btn('Erase').click()]);
  await page.locator('.camera').waitFor(); await wait(500);
  const empty = await stored();
  check('S8', 'nothing stored after erase', !empty.books.length && !empty.passages.length && !empty.photos.length && !empty.scans, JSON.stringify(empty));
  check('S8', 'no settings or book memory left', !empty.keys.some((k) => /flagscan\.(book|recent|draft|reviewed|preferences)/.test(k)), empty.keys.join());

  await go('#/settings');
  await page.locator('.settings input[type=file]').setInputFiles(file);
  await page.getByText('Restored:').waitFor();
  const after = await stored();
  const same = (k) => JSON.stringify(after[k]) === JSON.stringify(before[k]);
  check('S7', 'books back', same('books') && after.books.length > 0);
  check('S7', 'quotes and favourites back', same('passages'), JSON.stringify([before.passages, after.passages]).slice(0, 120));
  check('S7', 'page photos back', same('photos'));
  await page.locator('.settings input[type=file]').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
  await page.getByText('isn’t an Eton backup').waitFor();
  check('S7', 'a wrong file is refused politely', true);
});

await step('S6', 'offline', async () => {
  online = false;
  server.close(); server.closeAllConnections();
  await context.setOffline(true);
  await page.goto(ORIGIN + '/'); await page.locator('.camera').waitFor();
  for (const [name, hash] of screens) { await go(hash); check('S6', name, (await page.locator('#app > *').count()) > 0 && await page.locator('#app').innerText() !== ''); }
  await page.screenshot({ path: OUT + 'offline-settings.png' });
  if (hasPhoto) { await scanPage(); check('S6', 'reads a page offline', true); }
  else check('S6', 'read a page offline: no test photo', 'skip');
});

await step('S12', 'manifest', async () => {
  const m = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
  check('S12', 'names and URLs', !!(m.name && m.short_name && m.start_url && m.scope && m.display === 'standalone'));
  check('S12', 'icons', ['192x192', '512x512'].every((s) => m.icons.some((i) => i.sizes === s)) && m.icons.some((i) => i.purpose === 'maskable'));
});

const allowed = /^(openlibrary\.org|covers\.openlibrary\.org|(.+\.)?archive\.org)$/;
const strays = [...outside].filter((h) => !allowed.test(h));
check('S3', 'only allowed places are contacted', !strays.length, strays.join(', '));
const html = readFileSync(join(DIST, 'index.html'), 'utf8');
check('S4', 'content security policy present', html.includes('Content-Security-Policy'));
check('S4', 'no console errors or blocked requests', !errors.length, [...new Set(errors)].slice(0, 5).join(' | '));

await browser.close();
if (server.listening) server.close();
let failed = 0;
for (const id of [...results.keys()].sort((a, b) => a.slice(1) - b.slice(1))) {
  const r = results.get(id);
  failed += r.fails.length;
  console.log(`${r.fails.length ? 'FAIL' : r.skipped.length ? 'SKIP' : 'pass'} ${id}  ${r.passes} ok${r.fails.length ? `, ${r.fails.length} failed` : ''}`);
  for (const f of r.fails) console.log('       ✗ ' + f);
  for (const s of r.skipped) console.log('       – ' + s);
}
console.log(failed ? `\n${failed} failing` : '\nall checks pass (S14 is `npx vitest run && npm run build`)');
process.exit(failed ? 1 : 0);
