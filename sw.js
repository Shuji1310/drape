// Offline shell. The cache name follows version.js, so a new version replaces the old files.
importScripts('./version.js');
const CACHE = `drape-${self.DRAPE_VERSION}`;
const SHELL = [
  './', 'index.html', 'version.js', 'manifest.webmanifest', 'css/app.css', 'fonts/geist.woff2', 'fonts/geist-ext.woff2',
  'icons/icon.svg', 'icons/icon-192.png',
  'js/main.js', 'js/app.js', 'js/db.js', 'js/taxonomy.js', 'js/image.js', 'js/ui.js', 'js/ai.js', 'js/suggest.js', 'js/weather.js', 'js/sample.js', 'js/form.js', 'js/cutout.js',
  'js/screens/today.js', 'js/screens/closet.js', 'js/screens/item.js', 'js/screens/scan.js', 'js/screens/outfits.js',
  'js/screens/builder.js', 'js/screens/plan.js', 'js/screens/stats.js', 'js/screens/settings.js',
  'js/vendor/charts.js', 'js/vendor/anthropic.js',
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('drape-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API and weather calls go straight to the network
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
