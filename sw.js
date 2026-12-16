// Service worker of the installed web app (PWA). Built into dist/ only (build.mjs); the dev server does not register it.
// The page, script and style go network first, so a new deploy shows at once and the cache is the offline fallback.
// Assets (models, textures, city data, audio) go cache first: they are large and change rarely; the cache name carries the build id.
const BUILD = '__BUILD__', CACHE = `skyline-${BUILD}`;
const SHELL = ['./', 'index.html', 'game.js', 'css/style.css', 'manifest.webmanifest', 'assets/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('skyline-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                         // fonts and other hosts: the browser's own cache
  if (req.headers.has('range')) return;                               // audio range requests stream past the cache
  const put = (res) => { if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (url.pathname.includes('/assets/') || url.pathname.includes('/vendor/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(put)));
  } else {
    e.respondWith(fetch(req).then(put).catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
  }
});
