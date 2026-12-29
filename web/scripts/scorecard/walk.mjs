// Uses the app like a person would and checks nothing is lost: npm run walk
// Needs the dev server on :5260 and the private test photos. Screenshots go to testdata/private/walk/ (never committed).
import { chromium } from 'playwright-core';
import { readdirSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const WEB = join(import.meta.dirname, '../..'), OUT = join(WEB, 'testdata/private/walk/'), PHOTOS = join(WEB, 'testdata/private/full/');
const LINES = join(WEB, '../../bookshelf/shelf/tools/bin/vision_lines');
mkdirSync(OUT, { recursive: true });
const cache = homedir() + '/Library/Caches/ms-playwright/', build = readdirSync(cache).filter((x) => x.startsWith('chromium_headless_shell')).sort().pop();
const browser = await chromium.launch({ executablePath: `${cache}${build}/chrome-headless-shell-mac-arm64/chrome-headless-shell` });
let ok = 0, bad = 0;
const TWO = '20261207_012327.jpg', ONE = '20261207_012303.jpg', THREE = '20261207_012338.jpg';
const reads = new Map();
let noMac = false;                               // only the scene that reloads without the Mac sets it

async function scene(name, photos, run) {
  const x = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await x.newPage(); p.setDefaultTimeout(12000);
  const check = (what, value, detail = '') => { if (value) ok++; else { bad++; console.log('FAIL', name, '·', what, detail); } };
  p.on('pageerror', (e) => check('no page error', false, String(e)));
  await x.route((u) => u.pathname.startsWith('/api/'), (r) => {
    if ((noMac && name === 'many') || !r.request().url().includes('/ocr') || !existsSync(LINES)) return r.fulfill({ status: 502, body: '' });
    const body = r.request().postDataBuffer(), key = body.length + ':' + body.subarray(5000, 5040).toString('hex');
    if (!reads.has(key)) {
      const f = join(tmpdir(), `walk-${process.pid}-${reads.size}.jpg`);
      writeFileSync(f, body);
      reads.set(key, JSON.parse(execFileSync(LINES, [f, 'en-US'], { maxBuffer: 1 << 28 }).toString()));
      unlinkSync(f);
    }
    return r.fulfill({ json: { lines: reads.get(key) } });
  });
  const t = {
    p, check, btn: (n) => p.getByRole('button', { name: n, exact: true }), shot: (n) => p.screenshot({ path: `${OUT}${name}-${n}.png` }),
    wait: (ms) => p.waitForTimeout(ms), hash: () => p.evaluate(() => location.hash),
    mark: () => p.locator('.quote-mark').innerText(), pageNo: () => p.locator('.page-input').inputValue(),
    tabs: () => p.locator('.flag-tab').count(),
    go: async (h) => { await p.evaluate((v) => { location.hash = v; }, h); await p.waitForTimeout(500); },
    save: async (n) => { await t.btn(n).click(); },
    quotes: () => p.evaluate(() => new Promise((done) => { const r = indexedDB.open('flagscan'); r.onsuccess = () => { const g = r.result.transaction('passages').objectStore('passages').getAll(); g.onsuccess = () => { r.result.close(); done(g.result); }; }; })),
    photosKept: () => p.evaluate(() => new Promise((done) => { const r = indexedDB.open('flagscan'); r.onsuccess = () => { const g = r.result.transaction('photos').objectStore('photos').getAllKeys(); g.onsuccess = () => { r.result.close(); done(g.result); }; }; })),
  };
  try {
    await p.goto('http://127.0.0.1:5260/'); await p.locator('.book-chip').waitFor();
    if (photos.length) {
      // start with no saved quotes, so the "already saved" question stays out of the way
      await p.evaluate(() => new Promise((done) => { const r = indexedDB.open('flagscan'); r.onsuccess = () => { const c = r.result.transaction('passages', 'readwrite'); c.objectStore('passages').clear(); c.oncomplete = () => { r.result.close(); done(); }; }; }));
      for (let i = 0; i < photos.length; i++) {
        await p.locator('input[type=file]').first().setInputFiles(PHOTOS + photos[i]);
        await p.locator('.scan-queue-button', { hasText: i ? `Review ${i + 1} photos` : 'Review 1 photo' }).waitFor({ timeout: 20000 });
      }
      await p.locator('.scan-queue-button').click(); await p.locator('.queue-tile').first().waitFor();
      await t.shot('photos');
      await t.btn('Start review').click(); await p.locator('.quote-mark').waitFor({ timeout: 40000 }); await t.wait(450);
    }
    await run(t);
  } catch (e) { bad++; console.log('FAIL', name, '· stopped:', String(e).split('\n')[0]); await t.shot('stopped').catch(() => {}); }
  await x.close();
}

const scenes = {
  adjust: () => scene('adjust', [TWO], async ({ p, check, btn, shot, wait, mark, pageNo, tabs }) => {
    const text = await mark(); await shot('quote');
    const ks = await p.locator('.quote-mark .w').evaluateAll((e) => e.map((q) => +q.dataset.k)), a = ks[0], z = ks.at(-1);
    const word = (k) => p.locator(`.w[data-k="${k}"]`), n = () => p.locator('.quote-mark .w').count();
    const y0 = (await word(z + 3).boundingBox()).y; await word(z + 3).click();
    check('later word lengthens', await n() === ks.length + 3); check('tapped word stays put', Math.abs((await word(z + 3).boundingBox()).y - y0) < 3);
    await word(a - 12).click(); check('can start earlier', await n() === ks.length + 15);
    await word(a).click(); await word(z).click(); check('back to the same words', await mark() === text);
    check('hyphen kept', !/domaingeneral/.test(text));
    await btn('Edit text').click(); await p.locator('.editor').fill(text + ' MINE'); await shot('edit'); await btn('Done').click(); await shot('edited');
    check('edit shown', /MINE/.test(await mark()));
    await p.goBack(); await p.locator('.queue-tile').waitFor(); await btn('Start review').click(); await p.locator('.quote-mark').waitFor();
    check('edit survives Back', /MINE/.test(await mark()));
    await btn('Use the page’s text again').click(); check('edit can be dropped', await mark() === text);
    await btn('Whole page').click(); await wait(400); await shot('whole'); await p.goBack(); await wait(400);
    check('Back leaves the whole page, not the review', await p.locator('.quote-mark').isVisible());
    await p.locator('.page-input').fill('222'); await p.keyboard.press('Enter');
    await btn('Whole page').click(); await wait(400);
    const box = await p.locator('.page-pic').boundingBox(); await p.touchscreen.tap(box.x + box.width * .6, box.y + box.height * .72); await wait(400);
    check('a tapped line becomes a quote', await tabs() === 3); check('new quote has the corrected page', await pageNo() === '222', await pageNo()); await shot('added');
    await btn('More').click(); await wait(150); await shot('menu'); await p.goBack(); await wait(300); const before = await tabs(); await btn('Remove').click(); await wait(300);
    check('removed tab is gone', await p.locator('.flag-tab').count() < before); await shot('removed');
    await btn('Undo').click(); await wait(300); check('and Undo brings it back', await p.locator('.flag-tab').count() === before);
  }),
  save: () => scene('save', [TWO, ONE], async ({ p, check, btn, shot, wait, quotes, photosKept, hash, pageNo }) => {
    await btn('Save').click(); await btn('Save, next photo').waitFor(); await shot('second');
    await p.locator('.flag-tab').first().click(); await btn('Undo').waitFor(); await shot('saved'); await btn('Undo').click(); await btn('Save').waitFor();
    check('undo removes it', (await quotes()).length === 0 && (await photosKept()).length === 0);
    await wait(500); await btn('Save').click(); await btn('Save, next photo').waitFor(); await wait(500);
    // correct the page and save in the same tap
    await p.locator('.page-input').click(); await p.keyboard.type('222'); await btn('Save, next photo').click();
    await p.waitForFunction(() => document.querySelector('.page-input')?.value !== '222'); await p.locator('.quote-mark').waitFor();
    let q = await quotes(); check('both quotes kept, both on the new page', q.length === 2 && q.every((x) => x.page === 222), JSON.stringify(q.map((x) => [x.id, x.page])));
    const kept = await photosKept(); check('each quote has its page photo', q.every((x) => kept.includes(x.photoId)));
    check('next photo has its own page', await pageNo() !== '222'); await wait(500);
    await btn('Save and finish').click(); await p.locator('.complete-list li').nth(2).waitFor(); await shot('finished');
    await p.reload(); await p.locator('.complete-list li').first().waitFor(); check('finish survives a reload', await p.locator('.complete-list li').count() === 3);
    await btn('Keep scanning').click(); await wait(300); check('back at the camera', await hash() === '#/');
    await p.goBack(); await wait(500); check('Back does not reopen an empty list', !(await hash()).includes('scan-queue'), await hash());
  }),
  hurry: () => scene('hurry', [TWO, ONE], async ({ p, check, btn, wait, quotes, hash }) => {
    const b = await btn('Save').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.touchscreen.tap(x, y); await wait(200); await p.touchscreen.tap(x, y);
    await btn('Save, next photo').waitFor(); await wait(700);   // however long the save takes
    check('double tap saves one', (await quotes()).length === 1, String((await quotes()).length));
    await p.evaluate(() => { document.querySelector('.review-main').click(); document.querySelector('.bar .round').click(); });
    for (let i = 0; i < 20 && (await quotes()).length < 2; i++) await wait(250);
    await wait(400);
    check('leaving while saving stays left', (await hash()) === '#/scan-queue', await hash());
    check('and both are saved', (await quotes()).length === 2);
    await p.locator('.queue-photo').first().click(); await p.locator('.quote-mark').waitFor(); await wait(300);
    check('saved tabs are remembered', await p.locator('.flag-tab.saved').count() === 2);
    await btn('More').click(); await btn('Retake photo').click(); await btn('Cancel retake').click(); await p.locator('.quote-mark').waitFor(); await wait(300);
    check('also after a cancelled retake', await p.locator('.flag-tab.saved').count() === 2);
  }),
  many: () => scene('many', [ONE, THREE], async ({ p, check, btn, shot, wait }) => {
    await btn('More').click(); await wait(300); await p.goBack(); await wait(300); check('Back closes the menu', await p.locator('.quote-mark').isVisible() && await p.locator('.review-menu').isHidden());
    await btn('Remove').click(); await wait(500); await shot('all-skipped');
    check('says all are removed', await p.getByText('All tabs removed').isVisible()); await btn('Bring back tabs').click();
    check('and brings them back', await p.locator('.quote-mark').isVisible());
    await btn('Whole page').click(); await wait(400); const box = await p.locator('.page-pic').boundingBox();
    await p.mouse.move(box.x + box.width * .3, box.y + box.height * .6); await p.mouse.down(); await p.mouse.move(box.x + box.width * .8, box.y + box.height * .66, { steps: 6 }); await p.mouse.up();
    await p.locator('.flag-tab.by-hand').waitFor({ timeout: 20000 }); check('drawing adds a quote', true); await shot('drawn');
    // text the first read missed, then away and back, then a reload
    await btn('Whole page').click(); await wait(400); const edge = await p.locator('.page-pic').boundingBox(), had = await p.locator('.flag-tab').count();
    await p.mouse.move(edge.x + edge.width * .3, edge.y + edge.height * .005); await p.mouse.down(); await p.mouse.move(edge.x + edge.width * .9, edge.y + edge.height * .14, { steps: 6 }); await p.mouse.up(); await wait(2500);
    if (await btn('Back to quote').isVisible()) await btn('Back to quote').click();
    const all = await p.locator('.flag-tab').count(), drawn = await p.locator('.quote-mark').innerText(); check('drew another', all > had, `${had} ${all}`);
    await btn('Back').click(); await btn('Start review').click(); await p.locator('.quote-mark').waitFor(); await wait(300);
    check('drawn quotes survive leaving', await p.locator('.flag-tab').count() === all && await p.locator('.quote-mark').innerText() === drawn);
    noMac = true; await p.reload(); await p.locator('.scan-queue-button').click(); await btn('Start review').click(); await p.locator('.quote-mark').waitFor({ timeout: 60000 }); await wait(300);
    check('and a reload with the Mac away', await p.locator('.flag-tab').count() === all && await p.locator('.quote-mark').innerText() === drawn); noMac = false;
  }),
  return: () => scene('return', [TWO], async ({ p, check, btn, wait, quotes, photosKept, go, hash }) => {
    await btn('Save').click(); await btn('Save and finish').waitFor(); await wait(300);
    await p.reload(); await p.locator('.scan-queue-button').click(); await p.getByText('1 of 2 saved').waitFor(); await btn('Continue review').click(); await p.locator('.quote-mark').waitFor({ timeout: 40000 });
    check('a reload remembers what was saved', await p.locator('.flag-tab.saved').count() === 1);
    await go('#/quotes'); await p.locator('.note-open').first().tap(); await btn('Delete').click(); await wait(400);
    check('its photo went with it', (await photosKept()).length === 0);
    await go('#/scan-queue'); await btn('Start review').click(); await p.locator('.quote-mark').waitFor(); await wait(400);   // no longer "Continue"
    check('a deleted quote is no longer marked saved', await p.locator('.flag-tab.saved').count() === 0);
    await btn('Save').click(); await btn('Save and finish').waitFor(); await wait(300);
    let q = await quotes(), kept = await photosKept(); check('saved again with its photo', q.length === 1 && kept.includes(q[0].photoId));
    // the page is corrected on the Quotes screen, then undone in Review
    await go('#/quotes'); await p.locator('.note-open').first().tap(); await btn('Edit').click(); await p.locator('.note-page-field input').fill('77'); await btn('Save').click(); await wait(400);
    await go('#/scan-queue'); await btn('Continue review').click(); await p.locator('.flag-tab.saved').click(); await p.locator('.review-second').click(); await wait(400);
    check('Undo still finds it', (await quotes()).length === 0);
    await btn('Back').click(); await wait(400); check('Back to the list', await hash() === '#/scan-queue');
    await btn('Start review').click(); await p.locator('.quote-mark').waitFor(); await btn('More').click(); await btn('Delete photo').click(); await wait(300); await p.goBack(); await wait(300);
    check('Back cancels the question', await p.locator('dialog.confirm').count() === 0 && await p.locator('.quote-mark').isVisible());
  }),
  // drag and pinch the photo, in Review, on the whole page and beside a saved quote
  photo: () => scene('photo', [TWO], async ({ p, check, btn, shot, wait, go, quotes }) => {
    const touch = await p.context().newCDPSession(p);
    const fingers = (type, pts) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const drag = async (from, to) => { await fingers('touchStart', from); for (let i = 1; i <= 8; i++) { await fingers('touchMove', from.map(([x, y], n) => [x + (to[n][0] - x) * i / 8, y + (to[n][1] - y) * i / 8])); await wait(16); } await fingers('touchEnd', []); await wait(120); };
    const at = (sel) => p.locator(sel).evaluate((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return { x: m.e, y: m.f, k: m.a }; });
    let a = await at('.page-pic'); await drag([[200, 200]], [[150, 120]]); let b = await at('.page-pic');
    check('one finger moves the photo', b.k === a.k && Math.abs(b.y - a.y + 80) < 12, JSON.stringify([a, b]));
    check('and does not open the whole page', await p.locator('.quote-mark').isVisible());
    await drag([[180, 200], [220, 200]], [[120, 200], [280, 200]]); let c = await at('.page-pic'); check('two fingers zoom in', c.k > b.k * 1.5, JSON.stringify([b, c])); await shot('zoomed');
    const k = await p.locator('.quote-mark .w').last().getAttribute('data-k'); await p.locator(`.w[data-k="${+k + 2}"]`).tap(); await wait(400);
    check('moving an end keeps your view', (await at('.page-pic')).k === c.k);
    await p.touchscreen.tap(200, 180); await wait(500); check('a tap still opens the whole page', await btn('Back to quote').isVisible());
    const n = await p.locator('.flag-tab').count(); a = await at('.page-pic'); await drag([[180, 400], [220, 400]], [[110, 400], [290, 400]]); b = await at('.page-pic');
    check('the whole page zooms too, without drawing', b.k > a.k * 1.5 && await p.locator('.flag-tab').count() === n, JSON.stringify([a, b])); await shot('whole-zoomed');
    await btn('Back to quote').click(); await wait(400);
    check('and comes back to the quote', await p.locator('.quote-mark .first').evaluate((e) => { const r = e.getBoundingClientRect(), q = document.querySelector('.quote-scroll').getBoundingClientRect(); return r.top >= q.top && r.bottom < q.top + 120; }));
    await btn('Save').click(); await btn('Save and finish').waitFor(); await wait(300);
    check('the quote knows where it is on the page', (await quotes())[0].spot?.length === 4);
    await go('#/quotes'); await p.locator('.note-open').first().tap(); await btn('Edit').click(); await p.locator('.quote-photo img').waitFor(); await wait(500); await shot('edit');
    check('typing waits for a tap', await p.evaluate(() => document.activeElement?.tagName !== 'TEXTAREA'));
    const known = await at('.quote-photo img'); const f = await p.locator('.quote-photo').boundingBox(); await drag([[200, f.y + 90]], [[190, f.y + 30]]);
    check('its photo moves', (await at('.quote-photo img')).y < known.y - 30); await btn('Cancel').click(); await wait(300);
    // saved before quotes kept their place: found again by reading the photo
    await p.evaluate(() => new Promise((done) => { const r = indexedDB.open('flagscan'); r.onsuccess = () => { const s = r.result.transaction('passages', 'readwrite'); const o = s.objectStore('passages'); o.getAll().onsuccess = (e) => { for (const q of e.target.result) { delete q.spot; o.put(q); } }; s.oncomplete = () => { r.result.close(); done(); }; }; }));
    await go('#/library'); await go('#/quotes'); await p.locator('.note-open').first().tap(); await btn('Edit').click(); await p.locator('.quote-photo img').waitFor();
    for (let i = 0; i < 40 && !(await quotes())[0].spot; i++) await wait(150); await wait(450); b = await at('.quote-photo img');
    check('an older quote is found on its photo', Math.abs(b.y - known.y) < 40 && Math.abs(b.k - known.k) < .3, JSON.stringify([known, b]));
    await p.locator('.note-editor textarea').tap(); await p.setViewportSize({ width: 390, height: 480 }); await wait(400); await shot('edit-keyboard');
    const save = await btn('Save').boundingBox(); check('Save stays above the keyboard', save.y + save.height <= 480, JSON.stringify(save));
  }),
  find: () => scene('find', [], async ({ p, check, btn, shot, wait, hash, go }) => {
    const book = { title: 'Inside the Box', author_name: ['David Epstein'], isbn: ['9780593715710'], first_publish_year: 2026 };
    await p.context().route(/openlibrary\.org|itunes\.apple\.com|googleapis\.com/, (r) => { const u = r.request().url();
      return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: u.includes('/search.json') ? { docs: /box/i.test(u) ? [book] : [] } : u.includes('itunes') ? { results: [{ trackName: 'Summary of Inside the Box', artistName: 'Someone', artworkUrl100: 'https://x.test/9798330093298.jpg/100x100bb.jpg' }] } : {}, ...(u.includes('/isbn/') ? { status: 404 } : {}) }); });
    const box = p.locator('input[type=search]');
    await go('#/library'); await box.fill('inside the box epstein'); await p.locator('.catalog .book-pick').first().waitFor(); await wait(200); await shot('library');
    check('the book comes before books about it', /David Epstein/.test(await p.locator('.catalog .book-pick').first().innerText()));
    await p.locator('.catalog .book-pick').first().tap(); await wait(700); check('adding opens the book', (await hash()) === '#/library/9780593715710', await hash()); await shot('added');
    await go('#/library'); await box.fill('inside the box'); await wait(900); check('then it is yours, not offered again', !(await p.locator('.catalog').innerText().catch(() => '')).includes('Epstein'));
    await go('#/'); await wait(400); await p.locator('.chip-main').tap(); await wait(300); await box.fill('signal and'); await wait(200); check('the camera finds your own books', await p.locator('.book-finder .book-pick').first().isVisible()); await shot('camera');
    await box.fill('box epstein'); await wait(900); await p.locator('.book-finder .book-pick').first().tap(); await wait(500);
    check('and switches to them', /Inside the Box/i.test(await p.locator('.chip-main').getAttribute('aria-label') ?? '') && await p.locator('.sheet').isHidden());
  }),
  library: () => scene('library', [], async ({ p, check, btn, shot, wait, hash, go }) => {
    await p.locator('.chip-main').click(); await wait(300); await shot('books'); check('sheet offers books', await p.locator('.book-pick').count() > 3);
    await p.goBack(); await wait(300); check('Back closes the sheet', await p.locator('.sheet').isHidden() && await hash() === '#/' || await p.locator('.sheet').isHidden());
    await btn('Stop saving to this book').click(); await wait(200); await shot('no-book'); await btn('Undo').click(); await wait(200); check('book comes back', await p.locator('.book-chip').isVisible());
    await go('#/quotes'); await p.locator('.book-note').first().waitFor(); await wait(300); const n = await p.locator('.book-note').count();
    await p.locator('.note-open').first().tap(); await wait(200); await shot('options'); await p.goBack(); await wait(300);
    check('Back closes the options', await p.locator('.note-actions').count() === 0 && await hash() === '#/quotes', await hash());
    await p.locator('.note-open').first().tap(); await btn('Edit').click(); await wait(200); await shot('edit');
    await p.locator('.note-page-field input').fill('77'); await btn('Save').click(); await wait(400); check('page edited', await p.getByText('Page 77').count() === 1); check('no copy made', await p.locator('.book-note').count() === n);
    await p.locator('.note-open').first().tap(); await btn('Delete').click(); await wait(300); check('deleted', await p.locator('.book-note').count() === n - 1);
    await btn('Undo').click(); await wait(300); check('delete undone', await p.locator('.book-note').count() === n);
    await p.locator('.sort-stretch .sw[data-selected]').click(); await wait(300); await p.goBack(); await wait(300); check('Back closes Sort', await hash() === '#/quotes' && await p.locator('.sort-stretch[data-open]').count() === 0);
    await p.locator('input[type=search]').fill('zzxx'); await btn('Clear search').click(); check('search clears', await p.locator('.book-note').count() === n);
    await go('#/library/9781787634114'); await wait(900); await shot('book'); await btn('Book photos').click(); await wait(200); await p.goBack(); await wait(300); check('Back closes Book photos', (await hash()).includes('/9781787634114') && await p.locator('.book-photo-sheet[open]').count() === 0); await p.locator('.note-open').first().scrollIntoViewIfNeeded(); await p.mouse.wheel(0, 300); await wait(300); await shot('book-quotes');
    await go('#/settings'); await shot('settings');
  }),
};
const only = process.argv.slice(2);
const picked = Object.keys(scenes).filter((k) => !only.length || only.includes(k));
// 'hurry' measures taps a fraction of a second apart, so it runs alone
await Promise.all(picked.filter((k) => k !== 'hurry').map((k) => scenes[k]()));
if (picked.includes('hurry')) await scenes.hurry();
await browser.close();
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
