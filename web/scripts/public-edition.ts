// What only the public build gets: a content security policy, privacy and credits pages, the licences of
// everything shipped, and a small list of files to download at install.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

// Everything comes from this site except book lookups and cover pictures.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://covers.openlibrary.org https://archive.org https://*.archive.org",
  "connect-src 'self' data: blob: https://openlibrary.org",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const PACKAGES = ['tesseract.js', 'tesseract.js-core', 'zxing-wasm', 'barcode-detector', 'fflate', 'idb',
  '@fontsource-variable/inter', '@fontsource-variable/noto-sans-tc', '@fontsource-variable/noto-serif-tc',
  '@fontsource/literata', '@fontsource/eb-garamond', '@fontsource/libre-caslon-text', '@fontsource/crimson-pro',
  '@fontsource/libre-baskerville'];

const read = (path: string) => readFileSync(fileURLToPath(new URL('../node_modules/' + path, import.meta.url)), 'utf8');

function notices(): string {
  const parts = PACKAGES.map((name) => {
    const meta = JSON.parse(read(`${name}/package.json`));
    const file = name === 'tesseract.js' ? 'LICENSE.md' : 'LICENSE';
    return `${name} ${meta.version} (${typeof meta.license === 'string' ? meta.license : 'see below'})\n\n${read(`${name}/${file}`).trim()}`;
  });
  parts.push('Text reading models (English, Traditional Chinese)\n\nFrom the Tesseract project (github.com/tesseract-ocr/tessdata_best), Apache License 2.0.');
  parts.push('ZXing-C++, inside the barcode reader\n\nCopyright ZXing authors, Apache License 2.0.');
  parts.push('Licences of code inside the text reader\n\n' + read('tesseract.js/dist/worker.min.js.LICENSE.txt').trim());
  return parts.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n\n' + '-'.repeat(72) + '\n\n' + read('tesseract.js-core/LICENSE').trim() + '\n';
}

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title} · Eton</title>
<style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;max-width:36rem;margin:0 auto;padding:24px 18px 64px}h1{font-size:1.6rem}h2{font-size:1.1rem;margin-top:2rem}a{color:inherit;display:inline-block;padding:4px 0;min-height:24px}</style>
</head><body><p><a href="./">Back to Eton</a></p><main><h1>${title}</h1>
${body}
</main></body></html>
`;

const privacy = page('Privacy', `<p>Eton has no account, no ads and no tracking. It has no server of its own that receives your data.</p>
<h2>What stays on your phone</h2>
<p>Your books, the quotes you save, photos of pages and covers, and your settings. They are stored by your browser. Clearing the browser's site data deletes them. You can save them as a ZIP file, or erase them all, in Settings.</p>
<h2>Camera</h2>
<p>Pictures are read on your phone. They are not uploaded.</p>
<h2>What leaves your phone</h2>
<ul>
<li><strong>Open Library</strong> (Internet Archive) receives the ISBN of a book you scan, and the words you type when you search for a book online.</li>
<li><strong>Cover pictures</strong> load from Open Library and the Internet Archive, which can see your IP address and which cover was asked for.</li>
<li><strong>The host of this site</strong> can see your IP address when the app downloads its own files.</li>
</ul>
<p>Nothing else is sent. Quotes and page photos are never sent anywhere unless you share the ZIP file yourself.</p>`);

const credits = page('Credits', `<p>Book information and covers come from <a href="https://openlibrary.org">Open Library</a>, a project of the Internet Archive.</p>
<p>Text is read on your phone by <a href="https://github.com/naptha/tesseract.js">Tesseract.js</a>. Barcodes are read by your browser, or by <a href="https://github.com/Sec-ant/barcode-detector">barcode-detector</a> and ZXing-C++.</p>
<p>Fonts: Inter, Literata, EB Garamond, Libre Caslon Text, Crimson Pro, Libre Baskerville, Noto Sans TC and Noto Serif TC, all under the SIL Open Font License.</p>
<p><a href="./third-party-notices.txt">Full licence texts</a></p>`);

export function publicEdition(): Plugin {
  return {
    name: 'eton-public-edition',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
        { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head' },
      ],
    },
    // the shared service worker has one line about the Mac's API
    writeBundle(options) {
      const sw = join(options.dir!, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').split('\n').filter((line) => !line.includes('/api/')).join('\n'));
    },
    generateBundle(_, bundle) {
      this.emitFile({ type: 'asset', fileName: 'privacy.html', source: privacy });
      this.emitFile({ type: 'asset', fileName: 'credits.html', source: credits });
      this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: notices() });
      // At install: the app itself. Chinese fonts and the text reader are fetched when first used, then kept.
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.includes('noto-') && !/(prince|meditations|walden)-/.test(f) && f !== 'precache.json');
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify([...files, 'privacy.html', 'credits.html', 'zxing/zxing_reader.wasm']) });
    },
  };
}
