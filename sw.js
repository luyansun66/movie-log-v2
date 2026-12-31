const CACHE_NAME = 'mujian-modern-archive-shell-v169';
const SHELL = ['./', './index.html', './assets/logo-dark.svg?v=20261231-162', './assets/favicon-32.png?v=20261231-162', './assets/apple-touch-icon.png?v=20261231-162', './assets/icon-192.png?v=20261231-162', './assets/icon-512.png?v=20261231-162', './assets/icon-maskable-512.png?v=20261231-162', './assets/clapperboard-reel-logo-gray.svg?v=20261231-162', './styles/tokens.css?v=20261231-162', './styles/app.css?v=20261231-162', './styles/poster-wall.css?v=20261231-162', './styles/viewing.css?v=20261231-162', './styles/detail.css?v=20261231-162', './styles/film-stills.css?v=20261231-162', './styles/library-search.css?v=20261231-162', './styles/stats.css?v=20261231-162', './src/app.js?v=20261231-162', './src/home-screen.js?v=20261231-162', './src/model.js?v=20261231-162', './src/release-date.js?v=20261231-162', './src/poster.js?v=20261231-162', './src/poster-crop.js?v=20261231-162', './src/store.js?v=20261231-162', './src/gestures.js?v=20261231-162', './src/dom.js?v=20261231-162', './src/navigation.js?v=20261231-162', './src/liquid-glass-lens.js?v=20261231-162', './src/liquid-glass-button.js?v=20261231-162', './src/poster-wall.js?v=20261231-162', './src/wall-snapshot.js?v=20261231-162', './src/viewing-cards.js?v=20261231-162', './src/history-scrubber.js?v=20261231-162', './src/film-stills.js?v=20261231-162', './src/film-stills-sort.js?v=20261231-162', './src/film-stills-model.js?v=20261231-162', './src/film-stills-images.js?v=20261231-162', './src/film-stills-viewer.js?v=20261231-162', './src/detail.js?v=20261231-162', './src/detail-editor.js?v=20261231-162', './src/douban.js?v=20261231-162', './src/add-movies.js?v=20261231-162', './src/library-search.js?v=20261231-162', './src/statistics.js?v=20261231-162', './src/world-map-data.js?v=20261231-162', './src/stats-page.js?v=20261231-162', './src/globe-deps.js?v=20261231-162', './src/globe-engine.js?v=20261231-162', './src/globe-explorer.js?v=20261231-162', './src/journey-countries.js?v=20261231-162', './src/filmstrip-artwork.js?v=20261231-162', './src/globe-fallback-centroids.js?v=20261231-162', './manifest.webmanifest?v=20261231-162'];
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
