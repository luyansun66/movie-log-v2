const CACHE_NAME = 'mujian-modern-archive-shell-v114';
const SHELL = ['./', './index.html', './assets/clapperboard-reel-logo-gray.svg?v=20261226-107', './styles/tokens.css?v=20261226-107', './styles/app.css?v=20261226-107', './styles/poster-wall.css?v=20261226-107', './styles/viewing.css?v=20261226-107', './styles/detail.css?v=20261226-107', './styles/library-search.css?v=20261226-107', './styles/stats.css?v=20261226-107', './src/app.js?v=20261226-107', './src/home-screen.js?v=20261226-107', './src/model.js?v=20261226-107', './src/release-date.js?v=20261226-107', './src/poster.js?v=20261226-107', './src/poster-crop.js?v=20261226-107', './src/store.js?v=20261226-107', './src/gestures.js?v=20261226-107', './src/dom.js?v=20261226-107', './src/navigation.js?v=20261226-107', './src/liquid-glass-lens.js?v=20261226-107', './src/liquid-glass-button.js?v=20261226-107', './src/poster-wall.js?v=20261226-107', './src/viewing-cards.js?v=20261226-107', './src/detail.js?v=20261226-107', './src/detail-editor.js?v=20261226-107', './src/douban.js?v=20261226-107', './src/add-movies.js?v=20261226-107', './src/library-search.js?v=20261226-107', './src/statistics.js?v=20261226-107', './src/world-map-data.js?v=20261226-107', './src/stats-page.js?v=20261226-107', './src/globe-deps.js?v=20261226-107', './src/globe-engine.js?v=20261226-107', './src/globe-explorer.js?v=20261226-107', './manifest.webmanifest?v=20261226-107'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mujian-modern-archive-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(fetch(event.request, { cache: 'no-store' }).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(event.request, response.clone()));
    return response;
  }).catch(() => caches.open(CACHE_NAME).then(cache => cache.match(event.request))));
});
