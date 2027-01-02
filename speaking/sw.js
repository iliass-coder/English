const CACHE = 'wordrandom-speaking-ad7406c92e5c8210';
const ASSETS = ['./', './index.html', './styles.css', './practice.js', './core.js', './app.js', './recordings.js', '../content/en-reformulation.json', '../content/fr-reformulation.json', '../content/en-impromptu.json', '../content/fr-impromptu.json'];
self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('wordrandom-speaking-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
    const known = ASSETS.map(asset => new URL(asset, self.location.href).pathname);
    if (!known.includes(url.pathname)) return;
    event.respondWith(caches.open(CACHE).then(async cache => {
        const cached = await cache.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        return fetch(event.request);
    }));
});
