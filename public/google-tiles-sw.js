/*
 * Service worker: keeps the 3D tiles this browser got from our server (`/v1/3dtiles/…`,
 * server/tiles.ts) in its cache for a while, so the district loads from disk on the next
 * visit without asking anyone. Registered by src/render/three/GoogleTiles3D.ts with
 * ?days=N (src/data/google3d.ts `cacheDays`).
 *
 * Tokens, keys and sessions are the server's business: the page never sees them.
 * A tile older than N days is asked for again; old tiles are swept out daily.
 */
const CACHE = 'poligona-3d-tiles';
const OLD_CACHES = ['google-3d-tiles', 'google-3d-session'];
const params = new URL(self.location.href).searchParams;
const DAYS = Number(params.get('days')) || 30;
const MAX_AGE = DAYS * 24 * 3600 * 1000;
const STAMP = 'x-cached-at';
const SWEEP_KEY = '/__sweep__/last';
const scope = new URL(self.registration.scope);
const PREFIX = `${scope.pathname}v1/3dtiles/`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      // what an older page kept straight from Google is not used any more
      for (const name of OLD_CACHES) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(PREFIX)) return;
  e.respondWith(serve(e, req));
});

const fresh = (res) => Date.now() - Number(res.headers.get(STAMP) || 0) < MAX_AGE;

async function serve(e, req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit && fresh(hit)) return hit;
  const res = await fetch(req);
  // a full disk (a phone) only means this tile is not kept: the game goes on
  if (res.ok) e.waitUntil(store(cache, req.url, res.clone()).catch(() => {}));
  e.waitUntil(sweepDaily(cache).catch(() => {}));
  return res;
}

async function store(cache, key, res) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, String(Date.now()));
  const body = await res.arrayBuffer();
  await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
}

async function sweepDaily(cache) {
  const last = await cache.match(SWEEP_KEY);
  if (last && Date.now() - Number(await last.text()) < 24 * 3600 * 1000) return;
  await cache.put(SWEEP_KEY, new Response(String(Date.now())));
  for (const req of await cache.keys()) {
    if (new URL(req.url).pathname === SWEEP_KEY) continue;
    const res = await cache.match(req);
    if (res && !fresh(res)) await cache.delete(req);
  }
}
