// Draws the covers of the three public-domain examples (src/examples.ts): our own artwork, no publisher art.
// node scripts/example-covers.mjs writes src/examples/<book>-<face>.jpg. Rerun only after changing a cover.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const WEB = join(import.meta.dirname, '..'), OUT = join(WEB, 'src/examples');
const cache = join(homedir(), 'Library/Caches/ms-playwright');
const shell = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1);
const font = (w) => `@font-face{font-family:L;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(WEB, `node_modules/@fontsource/literata/files/literata-latin-${w}-normal.woff2`)).toString('base64')})}`;

const N = 19, C = (N - 1) / 2;
// Each picture says how big the dot at (x, y) is, 0 to 1.
const crown = (x, y) => {
  const dx = Math.abs(x - C), base = y >= 14 && y <= 15 && dx <= 7;
  const points = y >= 5 && y <= 12 && dx <= 7 && y >= 12 - 7 * Math.max(1 - dx / 3.2, 1 - Math.abs(dx - 7) / 3.2);
  const jewel = (y === 3 && dx === 0) || (y === 3 && dx === 7);
  return base || points || jewel ? 1 : 0;
};
const rings = (x, y) => { const r = Math.hypot(x - C, y - C); return r > 9.3 ? 0 : 0.28 + 0.72 * (0.5 + 0.5 * Math.cos(r * 1.35)) ; };
const pond = (x, y) => {
  const dx = Math.abs(x - C), tree = (d) => d >= 0 && d <= 8 && dx <= (d % 3) * 1.15 + Math.floor(d / 3) * 1.6 + 0.2;
  if (y < 9) return tree(y) ? 1 : 0;
  if (y === 9) return 0.5;
  return tree(18 - y) && y % 2 === 0 ? 0.8 : y % 2 === 0 ? 0.3 : 0;
};
const BOOKS = [
  { id: 'prince', title: 'The Prince', author: 'Niccolò Machiavelli', bg: '#c9372c', ink: '#fff4dc', art: crown, spine: 14 },
  { id: 'meditations', title: 'Meditations', author: 'Marcus Aurelius', bg: '#f2b134', ink: '#2a2118', art: rings, spine: 18 },
  { id: 'walden', title: 'Walden', author: 'Henry David Thoreau', bg: '#1f7a4a', ink: '#eaf6dc', art: pond, spine: 22 },
];
const dots = (art, ink, w) => {
  const s = w / N;
  let out = '';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = art(x, y);
    out += `<circle cx="${(x + .5) * s}" cy="${(y + .5) * s}" r="${v ? s * .43 * Math.sqrt(v) : s * .07}" fill="${ink}" ${v ? '' : 'opacity=".55"'}/>`;
  }
  return `<svg width="${w}" height="${w}">${out}</svg>`;
};
const browser = await chromium.launch({ executablePath: join(cache, shell, 'chrome-headless-shell-mac-arm64/chrome-headless-shell') });
const page = await browser.newPage();
mkdirSync(OUT, { recursive: true });
async function shot(name, w, h, b, body) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>${font(400)}${font(700)}*{margin:0;box-sizing:border-box}body{width:${w}px;height:${h}px;background:${b.bg};color:${b.ink};font-family:L;overflow:hidden}</style>${body}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82 });
}
for (const b of BOOKS) {
  await shot(`${b.id}-front`, 600, 900, b, `<div style="padding:58px 54px 52px;height:100%;display:flex;flex-direction:column;justify-content:space-between">
    <h1 style="font:700 ${b.title.length > 10 ? 78 : 90}px/1 L;letter-spacing:-.025em">${b.title}</h1>${dots(b.art, b.ink, 492)}<p style="font:400 34px/1.2 L">${b.author}</p></div>`);
  const w = Math.round(900 * b.spine / 198);
  await shot(`${b.id}-spine`, w, 900, b, `<div style="position:absolute;left:50%;top:50%;width:900px;transform:translate(-50%,-50%) rotate(90deg);padding:0 44px;display:flex;justify-content:space-between;align-items:baseline;white-space:nowrap">
    <b style="font:700 38px/1 L">${b.title}</b><span style="font:400 24px/1 L">${b.author}</span></div>`);
  await shot(`${b.id}-back`, 600, 900, b, `<div style="height:100%;display:grid;place-items:center">${dots(b.art, b.ink, 200)}</div>`);
}
const sheet = (f) => `<img style="height:420px" src="data:image/jpeg;base64,${readFileSync(join(OUT, f)).toString('base64')}">`;
await page.setViewportSize({ width: 1150, height: 460 });
await page.setContent(`<body style="margin:20px;display:flex;gap:6px;background:#f7f2ea">${BOOKS.flatMap((b) => ['spine', 'front'].map((f) => sheet(`${b.id}-${f}.jpg`))).join('')}`);
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
await browser.close();
