/*
 * Service worker: keeps the 3D tiles this browser got from our server (`/v1/3dtiles/…`,
 * server/tiles.ts) in its cache for a while, so the district loads from disk on the next
 * visit without asking anyone. Registered by src/render/three/GoogleTiles3D.ts with
 * ?days=N (src/data/google3d.ts `cacheDays`).
 *
 * Tokens, keys and sessions are the server's business: the page never sees them.
 * A tile older than N days is asked for again; old tiles are swept out daily.
 *
 * The tilesets kept here (the .json files) name the tiles below them, and our server
 * fetches only tiles that a tileset on its own disk names. When that disk is new (the
 * site moved to another machine), a kept tileset names tiles the server has never heard
 * of: it answers 404 and the city would stay coarse there for good. So a 404 drops every
 * kept tileset, and the page asks our server for them again on its next load.
 *
 * A tileset is always asked of our server itself, past the browser's own HTTP cache
 * (`no-store`): that cache may still hold one from the old machine (it was sent as
 * immutable for 30 days), and dropping ours would only bring it back from there.
 */
const CACHE = 'poligona-3d-tiles-3';
// `poligona-3d-tiles`: kept before the site moved to its new machine (2026-12-16);
// `-2`: may hold tilesets the browser's HTTP cache kept from that machine
const OLD_CACHES = ['google-3d-tiles', 'google-3d-session', 'poligona-3d-tiles', 'poligona-3d-tiles-2'];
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

// what the diagnostics panel asks for (src/render/Diagnostics.ts): the tiles answered from
// this cache and asked of our server, and the bytes those brought, since the worker started
const told = { hits: 0, misses: 0, bytes: 0 };
self.addEventListener('message', (e) => {
  if (e.data === 'diag' && e.ports && e.ports[0]) e.ports[0].postMessage({ ...told });
});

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
  if (hit && fresh(hit)) {
    told.hits++;
    return hit;
  }
  const res = await fetch(req, isTileset(req.url) ? { cache: 'no-store' } : undefined);
  told.misses++;
  told.bytes += Number(res.headers.get('content-length')) || 0;
  // a full disk (a phone) only means this tile is not kept: the game goes on
  if (res.ok) e.waitUntil(store(cache, req.url, res.clone()).catch(() => {}));
  else if (res.status === 404) e.waitUntil(dropTilesets(cache).catch(() => {}));
  e.waitUntil(sweepDaily(cache).catch(() => {}));
  return res;
}

async function store(cache, key, res) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, String(Date.now()));
  const body = await res.arrayBuffer();
  await cache.put(key, new Response(body, { status: res.status, statusText: res.statusText, headers }));
}

const isTileset = (url) => new URL(url).pathname.endsWith('.json');

let droppedAt = 0;

/** Our server does not know a tile a kept tileset names: forget the kept tilesets. */
async function dropTilesets(cache) {
  if (Date.now() - droppedAt < 60_000) return;
  droppedAt = Date.now();
  for (const req of await cache.keys()) if (isTileset(req.url)) await cache.delete(req);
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
