/*
 * Service worker: keeps Google 3D tiles in this browser's cache for a while after they
 * are downloaded, so the district loads from disk on the next visit, and keeps one
 * session for a few hours, so reloading or coming back does not open a new one.
 * Registered by src/render/three/GoogleTiles3D.ts with ?days=N&hours=H
 * (src/data/google3d.ts `cacheDays`, `sessionHours`).
 *
 * - A session is opened by Cesium ion's endpoint (which names Google's root) and by
 *   Google's root.json (which names the session in its tiles' addresses). Both are kept
 *   for H hours and given back on the next load: the same session, nothing new counted.
 *   When Google refuses a tile of that session (4xx), both are dropped before the
 *   refusal reaches the game, so the game's retry opens a fresh session.
 * - A tile's cache key drops the API key and the session token, which change between
 *   sessions. A tile older than N days is fetched again; old tiles are swept out daily.
 */
const CACHE = 'google-3d-tiles';
const SESSIONS = 'google-3d-session';
const params = new URL(self.location.href).searchParams;
const DAYS = Number(params.get('days')) || 30;
const MAX_AGE = DAYS * 24 * 3600 * 1000;
const SESSION_AGE = (Number(params.get('hours')) || 2.5) * 3600 * 1000;
const STAMP = 'x-cached-at';
const SWEEP_KEY = 'https://sweep.invalid/last';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.cesium.com' && /^\/v1\/assets\/\d+\/endpoint$/.test(url.pathname)) {
    e.respondWith(session(req, url.href));
    return;
  }
  if (url.hostname !== 'tile.googleapis.com' || !url.pathname.startsWith('/v1/3dtiles/')) return;
  if (url.pathname.endsWith('/root.json')) e.respondWith(session(req, keyOf(url)));
  else e.respondWith(serve(e, req, url));
});

function keyOf(url) {
  const u = new URL(url.href);
  u.searchParams.delete('key');
  u.searchParams.delete('session');
  return u.href;
}

const age = (res) => Date.now() - Number(res.headers.get(STAMP) || 0);
const fresh = (res) => age(res) < MAX_AGE;

/** What opens a session: given back while the session is young, else fetched and kept. */
async function session(req, key) {
  const cache = await caches.open(SESSIONS);
  const hit = await cache.match(key);
  if (hit && age(hit) < SESSION_AGE) return hit;
  const res = await fetch(req);
  if (res.ok) await store(cache, key, res.clone()).catch(() => {});
  return res;
}

async function serve(e, req, url) {
  const cache = await caches.open(CACHE);
  const key = keyOf(url);
  const hit = await cache.match(key);
  if (hit && fresh(hit)) return hit;
  const res = await fetch(req);
  // Google no longer takes this session: forget it before the game asks for a new one
  if (res.status >= 400 && res.status < 500 && url.searchParams.has('session')) await caches.delete(SESSIONS);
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
