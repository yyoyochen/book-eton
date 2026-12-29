import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { iconSystem } from './scripts/icon-system.ts';
import { demoData } from './scripts/demo-data.ts';
import { publicEdition } from './scripts/public-edition.ts';

// The version the phone shows: package version plus when this build was made.
// The shelf server reports the same string (version.json), so the app can tell
// whether it is the latest copy.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const d = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const VERSION = `${pkg.version} · ${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const buildMetadata = (studio = true): Plugin => ({
  name: 'flagscan-build-metadata',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION }) });
    if (studio) this.emitFile({ type: 'asset', fileName: 'typography-options.json',
      source: readFileSync(new URL('./src/typography-options.json', import.meta.url), 'utf8') });
  },
});

// Lists the built app files so the service worker can cache them at install:
// the first visit is then enough for the app to open offline.
const precache = (): Plugin => ({
  name: 'flagscan-precache',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
    this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
  },
});


// Dev only: the Eton editor's "Save as app defaults" button writes src/eton-defaults.json.
const etonDefaults = (): Plugin => ({
  name: 'eton-defaults',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__eton/save', (req, res) => {
      if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        try {
          const values = JSON.parse(body);
          const clean: Record<string, number> = {};
          for (const [k, v] of Object.entries(values)) if (/^[a-zA-Z]+$/.test(k) && typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
          writeFileSync(new URL('./src/eton-defaults.json', import.meta.url), JSON.stringify(clean, null, 2) + '\n');
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ saved: Object.keys(clean).length }));
        } catch { res.statusCode = 400; res.end('bad json'); }
      });
    });
  },
});

// `--mode public` is the build for other people: no Mac connection, no sync, no design tools.
export default defineConfig(({ mode }) => {
  const isPublic = mode === 'public';
  const pages = isPublic ? ['index.html'] : ['index.html', 'design-system.html', 'eton.html', 'eton-hop.html', 'eton-return.html', 'page-preview.html', 'book-options.html'];
  return {
  base: './',
  build: {
    outDir: isPublic ? 'dist-public' : 'dist',
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: pages.map((page) => fileURLToPath(new URL(page, import.meta.url))),
    },
  },
  worker: { format: 'es' },
  plugins: isPublic ? [buildMetadata(false), publicEdition()] : [precache(), buildMetadata(), iconSystem(VERSION), demoData(), etonDefaults()],
  define: { __APP_VERSION__: JSON.stringify(VERSION), __PUBLIC__: JSON.stringify(isPublic) },
  // in development the shelf server's capture API (FLAGSCAN_SHELF, default the
  // test server) answers /api, as it does when the Mac serves the built app
  server: { proxy: { '/api': process.env.FLAGSCAN_SHELF ?? 'http://127.0.0.1:8425' } },
  test: { include: ['test/**/*.test.ts'] },
  } as any;
});
