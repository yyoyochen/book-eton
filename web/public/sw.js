// Offline after first use. Hashed build files (assets/) and the large text
// reader files (tess/, zxing/) never change under the same name, so they are
// cache-first. Everything else on this site (the page, the manifest, icons,
// version.json) is network-first, so a rename or new icon shows up on the
// next open instead of being stuck in the cache. Book lookups and covers are
// not cached here: books are kept in the app's own storage.
const CACHE = 'flagscan-v6';
const IMMUTABLE = /\/(assets|tess|zxing)\//;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const fresh = (u) => new Request(u, { cache: 'reload' });
    const built = await fetch(fresh('./precache.json')).then((r) => r.json()).catch(() => []);
    await c.addAll(['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './favicon.svg', ...built.filter((f) => f !== 'index.html').map((f) => './' + f)].map(fresh));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('flagscan-') && k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

function networkFirst(req, key) {
  return fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return r;
  }).catch(() => caches.match(key, { ignoreSearch: true }));
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;      // the shelf server's API is always live
  if (e.request.mode === 'navigate') { e.respondWith(networkFirst(e.request, e.request)); return; }
  if (!IMMUTABLE.test(url.pathname)) { e.respondWith(networkFirst(e.request, e.request)); return; }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  })));
});
