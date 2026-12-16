/**
 * The game's server: Google's 3D tiles kept on our disk (server/tiles.ts), the real
 * places of the district (server/places.ts), and the shared world everyone plays in
 * together on `/ws` (server/sharedWorld.ts). Caddy in front of it gives https and serves the page itself
 * (server/deploy/). Built by `npm run build:server` into dist-server/main.js.
 *
 * Environment:
 *   PORT, HOST          where it listens (8080, 127.0.0.1)
 *   TILES_CACHE_DIR     where the tiles are kept (server/.cache/tiles)
 *   CESIUM_ION_TOKEN    Cesium ion's token for Google's tiles (or GOOGLE_TILES_KEY)
 *   PLACES_DB           the places store the import writes (server/.cache/places/places.sqlite)
 *   SITE_DIR            the built page, for the baked map (../site next to this file, else public/)
 *   IMAGERY_DIR         the baked aerial photos' data, for the parked cars (SITE_DIR/imagery, else
 *                       next to TILES_CACHE_DIR: on the machine both live in /var/lib/poligona)
 */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GOOGLE_3D } from '../src/data/google3d';
import { PlaceStore } from './places';
import { SharedWorld, loadWorld } from './sharedWorld';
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
const here = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
const siteDir = env.SITE_DIR || [here('../site'), here('../public')].find((d) => existsSync(join(d, 'poligona_map.json'))) || here('../public');
const imageryDir =
  [env.IMAGERY_DIR, join(siteDir, 'imagery'), env.TILES_CACHE_DIR && join(dirname(env.TILES_CACHE_DIR), 'imagery')]
    .filter((d): d is string => !!d)
    .find((d) => existsSync(join(d, 'manifest.json'))) ?? join(siteDir, 'imagery');
const shared = new SharedWorld(loadWorld(siteDir, imageryDir), (Math.random() * 2 ** 32) >>> 0);
console.log(`shared world: map from ${siteDir}, parked cars from ${imageryDir}`);

const server = createServer((req, res) => {
  void (async () => {
    if (await tiles.handle(req, res)) return;
    if (await places.handle(req, res)) return;
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, players: shared.players, tiles: { configured: tiles.configured, ...tiles.stats }, places: places.available }));
      return;
    }
    res.writeHead(404).end();
  })().catch((err: unknown) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

// the shared world: one line per player (Caddy passes /ws through)
const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: { threshold: 512 } });
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(req, socket, head, (ws) => shared.connect(ws));
});
shared.start();

const port = Number(env.PORT) || 8080;
const host = env.HOST || '127.0.0.1';
server.listen(port, host, () => {
  console.log(`poligona server on ${host}:${port}, tiles ${tiles.configured ? 'from Google' : 'from disk only (no token)'}`);
});
