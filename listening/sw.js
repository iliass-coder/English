const CACHE = 'wordrandom-quebec-listening-cd8ec45fe9d0271b';
const SHELL = ['./', './index.html', './styles.css', './practice.js', './core.js', './app.js', './clips.json', './sources.json', '../speaking/core.js', '../speaking/styles.css'];
const AUDIO = ["./audio/qc-silencio-musique-detente.mp3","./audio/qc-silencio-musique-habitude.mp3","./audio/qc-silencio-vacances-montagne.mp3","./audio/qc-silencio-courriels.mp3","./audio/qc-silencio-revenus.mp3","./audio/qc-silencio-stress.mp3","./audio/qc-silencio-gastronomie.mp3","./audio/qc-silencio-investissements.mp3","./audio/qc-silencio-premiere-neige.mp3","./audio/qc-silencio-soupe-variete.mp3","./audio/qc-silencio-soupe-quotidien.mp3","./audio/qc-silencio-soupe-assaisonnement.mp3","./audio/qc-podga-rester-engage.mp3","./audio/qc-podga-trois-leviers.mp3","./audio/qc-podga-liens-quotidien.mp3","./audio/qc-podga-role-effort.mp3","./audio/qc-podga-petits-choix.mp3","./audio/qc-podga-retroaction.mp3","./audio/qc-podga-distance-plate.mp3","./audio/qc-podga-presence-nonverbale.mp3","./audio/qc-podga-socialisation.mp3","./audio/qc-podga-dans-le-fond.mp3","./audio/qc-podga-plusieurs-chemins.mp3","./audio/qc-podga-propre-couleur.mp3","./audio/qc-podga-faire-participer.mp3","./audio/qc-podga-initiatives-video.mp3"]; // Replaced by the build with validated local audio paths.

async function broadcast(value) {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    for (const client of clients) client.postMessage(value);
}
self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        await cache.addAll(SHELL);
        let done = 0;
        for (const file of AUDIO) {
            await cache.add(file);
            await broadcast({ type: 'listening-cache-progress', done: ++done, total: AUDIO.length });
        }
        await self.skipWaiting();
    })());
});
self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('wordrandom-quebec-listening-') && key !== CACHE).map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});
self.addEventListener('message', event => {
    if (event.data?.type !== 'listening-cache-status') return;
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        const present = await Promise.all(AUDIO.map(file => cache.match(new URL(file, self.location.href))));
        event.ports[0]?.postMessage({ ready: present.every(Boolean), total: AUDIO.length });
    })());
});
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
    const allowed = [...SHELL, ...AUDIO].map(file => new URL(file, self.location.href).pathname);
    if (!allowed.includes(url.pathname)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE), cached = await cache.match(event.request.url, { ignoreSearch: true });
        if (!cached) return fetch(event.request);
        const range = event.request.headers.get('range');
        if (!range || !AUDIO.some(file => new URL(file, self.location.href).pathname === url.pathname)) return cached;
        const bytes = await cached.arrayBuffer(), match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.byteLength}` } });
        const start = match[1] ? Number(match[1]) : Math.max(0, bytes.byteLength - Number(match[2]));
        const end = match[1] && match[2] ? Math.min(Number(match[2]), bytes.byteLength - 1) : bytes.byteLength - 1;
        if (start > end || start >= bytes.byteLength) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes.byteLength}` } });
        return new Response(bytes.slice(start, end + 1), { status: 206, headers: { 'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${start}-${end}/${bytes.byteLength}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) } });
    })());
});
