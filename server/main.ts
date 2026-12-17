/**
 * The game's server: Google's 3D tiles kept on our disk (server/tiles.ts), the real
 * places of the district (server/places.ts), the baked map in cells (server/mapFiles.ts),
 * a log line for a page that a phone killed (server/gone.ts),
 * and the shared world everyone plays in
 * together on `/ws` (server/sharedWorld.ts). Caddy in front of it gives https and serves the page itself
 * (server/deploy/). Built by `npm run build:server` into dist-server/main.js.
 *
 * Environment:
 *   PORT, HOST          where it listens (8080, 127.0.0.1)
 *   TILES_CACHE_DIR     where the tiles are kept (server/.cache/tiles)
 *   CESIUM_ION_TOKEN    Cesium ion's token for Google's tiles (or GOOGLE_TILES_KEY)
 *   PLACES_DB           the places store the import writes (server/.cache/places/places.sqlite)
 *   MAP_DIR             the baked map (`npm run bake-map`): SITE_DIR/map, else ../site/map next to
 *                       this file (a deployed build), else public/map
 *   SITE_DIR            the built page (only for its map/)
 */
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GOOGLE_3D } from '../src/data/google3d';
import { missingFlags } from './collector';
import { GoneLog } from './gone';
import { MapFiles, mapIndex } from './mapFiles';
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
const mapDir =
  [env.MAP_DIR, env.SITE_DIR && join(env.SITE_DIR, 'map'), here('../site/map'), here('../public/map')]
    .filter((d): d is string => !!d)
    .find((d) => mapIndex(d) !== null) ?? here('../public/map');
const mapFiles = new MapFiles(mapDir);
const gone = new GoneLog();
const world = loadWorld(mapDir);
const shared = new SharedWorld(world, (Math.random() * 2 ** 32) >>> 0, mapIndex(mapDir)?.id);
console.log(`shared world: map ${mapIndex(mapDir)?.id} from ${mapDir}`, world.stats);
if (missingFlags().length) console.log(`world: node was started without ${missingFlags().join(' ')}: full collections of memory will come while people play (server/collector.ts)`);

const server = createServer((req, res) => {
  // what went out on this line for this request (one at a time on a line: Caddy does not pipeline)
  const sent = req.socket.bytesWritten;
  res.on('finish', () => shared.metrics.http(req.socket.bytesWritten - sent));
  void (async () => {
    if (await tiles.handle(req, res)) return;
    if (await places.handle(req, res)) return;
    if (await mapFiles.handle(req, res)) return;
    if (await gone.handle(req, res)) return;
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, players: shared.players, world: shared.metrics.last, tiles: { configured: tiles.configured, ...tiles.stats }, places: places.available }));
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
// Snapshots are compressed (a phone's data plan), with small buffers: zlib's own are 16 KB, each filled
// over many messages and so alive long enough to outlive the young generation: a megabyte a second of
// buffers that only a full collection frees, and V8 runs one for every 64 MB of them (server/collector.ts)
const sockets = new WebSocketServer({
  noServer: true,
  maxPayload: 64 * 1024,
  perMessageDeflate: { threshold: 512, zlibDeflateOptions: { chunkSize: 4096 }, zlibInflateOptions: { chunkSize: 1024 } },
});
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
