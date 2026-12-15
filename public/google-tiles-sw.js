/*
 * Service worker: keeps Google 3D tiles in this browser's cache for a while after they
 * are downloaded, so the district loads from disk on the next visit, and opens a
 * session only when a tile has to come from Google. Registered by
 * src/render/three/GoogleTiles3D.ts with ?days=N&hours=H (src/data/google3d.ts
 * `cacheDays`, `sessionHours`).
 *
 * - What a session starts from (Cesium ion's endpoint answer, which names Google's
 *   root, and Google's root.json) is kept like a tile and given back to the game as
 *   it is: a district already in the cache loads without asking anyone for anything.
 * - A tile that is not in the cache needs a live session. One opened less than H hours
 *   ago is used; otherwise a new one is opened here (root.json fetched again, and kept
 *   for the next load), once for all the tiles waiting, and the tile's address is
 *   given that session. When Google refuses the tile (4xx), a new session is opened
 *   and the tile asked for once more.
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
const ROOT = 'https://tile.googleapis.com/v1/3dtiles/root.json';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.cesium.com' && /^\/v1\/assets\/\d+\/endpoint$/.test(url.pathname)) {
    e.respondWith(start(req, url.href));
    return;
  }
  if (url.hostname !== 'tile.googleapis.com' || !url.pathname.startsWith('/v1/3dtiles/')) return;
  if (url.pathname.endsWith('/root.json')) e.respondWith(start(req, ROOT));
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

/** What a session starts from: the kept copy while it is fresh, else fetched (a session opened) and kept. */
async function start(req, key) {
  const cache = await caches.open(SESSIONS);
  const hit = await cache.match(key);
  if (hit && fresh(hit)) return hit;
  const res = await fetch(req);
  if (res.ok) await store(cache, key, res.clone()).catch(() => {});
  return res;
}

/** The session tiles are fetched with now: { key, session }, opened at most H hours ago. */
let live = null;
let opening = null;

async function session(apiKey, renew) {
  if (!renew && live && Date.now() - live.at < SESSION_AGE) return live;
  if (!renew && !live) {
    // a session opened by an earlier load, while it is young
    const kept = await (await caches.open(SESSIONS)).match(ROOT);
    const id = kept && age(kept) < SESSION_AGE ? sessionIn(await kept.clone().text()) : null;
    if (id) return (live = { key: apiKey, session: id, at: Number(kept.headers.get(STAMP)) });
  }
  opening ??= (async () => {
    const res = await fetch(`${ROOT}?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) {
      // the key itself is refused (Cesium ion may have changed it): the next load asks afresh
      await caches.delete(SESSIONS);
      throw new Error(`root.json ${res.status}`);
    }
    const copy = res.clone();
    const id = sessionIn(await res.text());
    if (!id) throw new Error('root.json names no session');
    await store(await caches.open(SESSIONS), ROOT, copy).catch(() => {});
    return (live = { key: apiKey, session: id, at: Date.now() });
  })().finally(() => (opening = null));
  return opening;
}

function sessionIn(text) {
  const m = /[?&]session=([^&"\\]+)/.exec(text);
  return m ? m[1] : null;
}

async function serve(e, req, url) {
  const cache = await caches.open(CACHE);
  const key = keyOf(url);
  const hit = await cache.match(key);
  if (hit && fresh(hit)) return hit;
  // not in the cache: only now is a session needed
  const apiKey = url.searchParams.get('key');
  let res;
  if (!apiKey) res = await fetch(req);
  else {
    const ask = async (renew) => {
      const s = await session(apiKey, renew);
      const u = new URL(url.href);
      u.searchParams.set('key', s.key);
      u.searchParams.set('session', s.session);
      return fetch(u.href, { mode: 'cors', credentials: 'omit', signal: req.signal });
    };
    try {
      res = await ask(false);
      if (res.status >= 400 && res.status < 500) res = await ask(true);
    } catch (err) {
      if (req.signal.aborted) throw err;
      res = await fetch(req);
    }
  }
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
