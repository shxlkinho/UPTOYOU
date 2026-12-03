/**
 * Service worker UpToYou.
 * - Pagine, CSS e JS: NETWORK-FIRST (gli aggiornamenti arrivano subito;
 *   la cache serve solo offline).
 * - Immagini e icone: cache-first con aggiornamento in background.
 * - Richieste verso altri domini (Supabase, font, mappe) e non-GET: mai
 *   intercettate né salvate (nessun dato personale finisce in cache).
 *
 * Ad ogni rilascio incrementa VERSION: il browser rileva il file cambiato,
 * installa il nuovo worker e la pagina mostra "Aggiorna".
 */
const VERSION = '2026-12-03.2';
const CACHE = `uptoyou-${VERSION}`;
const PRECACHE = [
  './', './index.html', './test.html', './offline.html', './per-le-scuole.html', './js/per-le-scuole.js', './classe.html', './js/classe.js', './trova-scuola.html', './js/trova-scuola.js', './js/scuole-zona.js',
  './css/fonts.css', './css/style.css', './css/auth.css',
  './fonts/poppins-latin-400-normal.woff2', './fonts/poppins-latin-600-normal.woff2', './fonts/poppins-latin-800-normal.woff2',
  './js/vendor/supabase-2.119.1.min.js', './js/supabase-client.js', './js/utils.js', './js/app.js', './js/share-card.js', './js/test-orientamento.js',
  './manifest.json', './img/icon-192.png', './img/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // un file mancante non deve bloccare l'installazione
      Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null)))
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('uptoyou-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(url) {
  return /\.(png|jpe?g|webp|avif|svg|ico|woff2?)$/i.test(url.pathname);
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (cached) return cached;
    if (request.mode === 'navigate') return (await cache.match('./offline.html')) || Response.error();
    return Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then((res) => { if (res && res.ok) cache.put(request, res.clone()); return res; }).catch(() => null);
  return cached || (await network) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase, CDN, font: lascia passare
  event.respondWith(isStaticAsset(url) ? staleWhileRevalidate(request) : networkFirst(request));
});
