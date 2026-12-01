// Offline cache. Bump VERSION when any file changes.
const VERSION = 'leapline-v5';
const RUNTIME = 'leapline-vendor-v1'; // big model files: cached on first use, kept across app updates
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'plan.js', 'measure.js', 'pose.js', 'live.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'assets/fonts/barlow-condensed-400-latin.woff2', 'assets/fonts/barlow-condensed-700-latin.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== RUNTIME).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const url = new URL(e.request.url);
  if (url.pathname.includes('/vendor/')) {
    e.respondWith(caches.open(RUNTIME).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
