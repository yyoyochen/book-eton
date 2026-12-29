// Self-host Tesseract's worker, WebAssembly core and the two language models
// under public/tess/, so text reading needs no CDN and works offline once the
// service worker has cached them. Runs before dev and build.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'tess');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });
const copy = (from, to) => { if (!existsSync(to)) cpSync(from, to); };
copy(join(nm, 'tesseract.js/dist/worker.min.js'), join(out, 'worker.min.js'));
for (const v of ['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm']) {
  copy(join(nm, 'tesseract.js-core', `${v}.wasm.js`), join(out, 'core', `${v}.wasm.js`));
}
for (const l of ['eng', 'chi_tra']) {
  copy(join(nm, `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), join(out, 'lang', `${l}.traineddata.gz`));
}
mkdirSync(join(root, 'public', 'zxing'), { recursive: true });
copy(join(nm, 'zxing-wasm/dist/reader/zxing_reader.wasm'), join(root, 'public', 'zxing', 'zxing_reader.wasm'));
console.log('tesseract + zxing assets ready in public/');
