/**
 * The game's server: Google's 3D tiles kept on our disk (server/tiles.ts), the real
 * places of the district (server/places.ts), and later the multiplayer rooms. Caddy in front of it gives https and serves the page itself
 * (server/deploy/). Built by `npm run build:server` into dist-server/main.js.
 *
 * Environment:
 *   PORT, HOST          where it listens (8080, 127.0.0.1)
 *   TILES_CACHE_DIR     where the tiles are kept (server/.cache/tiles)
 *   CESIUM_ION_TOKEN    Cesium ion's token for Google's tiles (or GOOGLE_TILES_KEY)
 *   PLACES_DB           the places store the import writes (server/.cache/places/places.sqlite)
 */
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { GOOGLE_3D } from '../src/data/google3d';
import { PlaceStore } from './places';
import { TileCache } from './tiles';

const env = process.env;
const tiles = new TileCache({
  cacheDir: env.TILES_CACHE_DIR || fileURLToPath(new URL('../server/.cache/tiles', import.meta.url)),
  ionToken: env.CESIUM_ION_TOKEN || undefined,
  googleKey: env.GOOGLE_TILES_KEY || undefined,
  ionAsset: GOOGLE_3D.ion.asset,
  rootDays: GOOGLE_3D.server.rootDays,
  sessionHours: GOOGLE_3D.server.sessionHours,
  browserDays: GOOGLE_3D.cacheDays,
});

const places = new PlaceStore({
  db: env.PLACES_DB || fileURLToPath(new URL('../server/.cache/places/places.sqlite', import.meta.url)),
});

const server = createServer((req, res) => {
  void (async () => {
    if (await tiles.handle(req, res)) return;
    if (await places.handle(req, res)) return;
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, tiles: { configured: tiles.configured, ...tiles.stats }, places: places.available }));
      return;
    }
    res.writeHead(404).end();
  })().catch((err: unknown) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

const port = Number(env.PORT) || 8080;
const host = env.HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log(`poligona server on ${host}:${port}, tiles ${tiles.configured ? 'from Google' : 'from disk only (no token)'}`);
});
