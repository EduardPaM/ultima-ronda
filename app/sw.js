// Guarda el juego completo para abrirlo sin internet (modo de un solo teléfono) y cargar al instante.
const V = 'ultima-ronda-__VERSION__', FILES = __FILES__;
addEventListener('install', e => e.waitUntil(caches.open(V).then(async c => { for (let i = 0; i < FILES.length; i += 8) await Promise.all(FILES.slice(i, i + 8).map(f => c.add(new Request(f, { cache: 'reload' })))); }).then(() => { if (!registration.active) return skipWaiting(); })));
addEventListener('message', e => { if (e.data === 'ya') skipWaiting(); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ultima-ronda-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(registration.scope)) return; e.respondWith(caches.open(V).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
