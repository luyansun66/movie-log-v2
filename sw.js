const CACHE_NAME = 'mujian-modern-archive-shell-v89';
const SHELL = ['./', './index.html', './styles/tokens.css?v=20261223-82', './styles/app.css?v=20261223-82', './styles/poster-wall.css?v=20261223-82', './styles/viewing.css?v=20261223-82', './styles/detail.css?v=20261223-82', './src/app.js?v=20261223-82', './src/home-screen.js?v=20261223-82', './src/model.js?v=20261223-82', './src/release-date.js?v=20261223-82', './src/poster.js?v=20261223-82', './src/poster-crop.js?v=20261223-82', './src/store.js?v=20261223-82', './src/gestures.js?v=20261223-82', './src/dom.js?v=20261223-82', './src/navigation.js?v=20261223-82', './src/liquid-glass-lens.js?v=20261223-82', './src/poster-wall.js?v=20261223-82', './src/viewing-cards.js?v=20261223-82', './src/detail.js?v=20261223-82', './src/detail-editor.js?v=20261223-82', './src/add-movies.js?v=20261223-82', './manifest.webmanifest?v=20261223-82'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mujian-modern-archive-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request, { cache: 'no-store' }).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(event.request, response.clone()));
    return response;
  }).catch(() => caches.open(CACHE_NAME).then(cache => cache.match(event.request))));
});
