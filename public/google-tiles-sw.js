/*
 * Service worker: keeps Google 3D tiles in this browser's cache for a while after they
 * are downloaded, so the district loads from disk on the next visit. Registered by
 * src/render/three/GoogleTiles3D.ts with ?days=N (src/data/google3d.ts `cacheDays`).
 *
 * - root.json is never cached: it opens the session (and the bill) and must come from Google.
 * - The cache key drops the API key and the session token, which change between visits.
 * - A tile older than N days is fetched again; old tiles are swept out once a day.
 */
const CACHE = 'google-3d-tiles';
const DAYS = Number(new URL(self.location.href).searchParams.get('days')) || 30;
const MAX_AGE = DAYS * 24 * 3600 * 1000;
const STAMP = 'x-cached-at';
const SWEEP_KEY = 'https://sweep.invalid/last';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname !== 'tile.googleapis.com' || !url.pathname.startsWith('/v1/3dtiles/')) return;
  if (url.pathname.endsWith('/root.json')) return;
  e.respondWith(serve(e, req, url));
});

function keyOf(url) {
  const u = new URL(url.href);
  u.searchParams.delete('key');
  u.searchParams.delete('session');
  return u.href;
}

const fresh = (res) => Date.now() - Number(res.headers.get(STAMP) || 0) < MAX_AGE;

async function serve(e, req, url) {
  const cache = await caches.open(CACHE);
  const key = keyOf(url);
  const hit = await cache.match(key);
  if (hit && fresh(hit)) return hit;
  const res = await fetch(req);
  // a full disk (a phone) only means this tile is not kept: the game goes on
  if (res.ok) e.waitUntil(store(cache, key, res.clone()).catch(() => {}));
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
    if (req.url === SWEEP_KEY) continue;
    const res = await cache.match(req);
    if (res && !fresh(res)) await cache.delete(req);
  }
}
