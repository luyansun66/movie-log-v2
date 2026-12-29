const CACHE_NAME = 'mujian-modern-archive-shell-v148';
const SHELL = ['./', './index.html', './assets/logo-dark.svg?v=20261229-141', './assets/favicon-32.png?v=20261229-141', './assets/apple-touch-icon.png?v=20261229-141', './assets/icon-192.png?v=20261229-141', './assets/icon-512.png?v=20261229-141', './assets/icon-maskable-512.png?v=20261229-141', './assets/clapperboard-reel-logo-gray.svg?v=20261229-141', './styles/tokens.css?v=20261229-141', './styles/app.css?v=20261229-141', './styles/poster-wall.css?v=20261229-141', './styles/viewing.css?v=20261229-141', './styles/detail.css?v=20261229-141', './styles/library-search.css?v=20261229-141', './styles/stats.css?v=20261229-141', './src/app.js?v=20261229-141', './src/home-screen.js?v=20261229-141', './src/model.js?v=20261229-141', './src/release-date.js?v=20261229-141', './src/poster.js?v=20261229-141', './src/poster-crop.js?v=20261229-141', './src/store.js?v=20261229-141', './src/gestures.js?v=20261229-141', './src/dom.js?v=20261229-141', './src/navigation.js?v=20261229-141', './src/liquid-glass-lens.js?v=20261229-141', './src/liquid-glass-button.js?v=20261229-141', './src/poster-wall.js?v=20261229-141', './src/viewing-cards.js?v=20261229-141', './src/detail.js?v=20261229-141', './src/detail-editor.js?v=20261229-141', './src/douban.js?v=20261229-141', './src/add-movies.js?v=20261229-141', './src/library-search.js?v=20261229-141', './src/statistics.js?v=20261229-141', './src/world-map-data.js?v=20261229-141', './src/stats-page.js?v=20261229-141', './src/globe-deps.js?v=20261229-141', './src/globe-engine.js?v=20261229-141', './src/globe-explorer.js?v=20261229-141', './src/filmstrip-artwork.js?v=20261229-141', './src/globe-fallback-centroids.js?v=20261229-141', './manifest.webmanifest?v=20261229-141'];
const INDEX_URL = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE_NAME)
    .then(cache => cache.addAll(SHELL.map(url => new Request(new URL(url, self.registration.scope), { cache: 'reload' }))))
    .then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mujian-modern-archive-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || event.request.headers.has('range')
    || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(navigationResponse(event.request));
    return;
  }
  event.respondWith(cacheFirst(event.request));
});

async function navigationResponse(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(INDEX_URL);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(INDEX_URL, response.clone()).catch(() => {});
  return response;
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}
