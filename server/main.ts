/**
 * The game's server: Google's 3D tiles kept on our disk (server/tiles.ts), the real
 * places of the district (server/places.ts), the baked map in cells (server/mapFiles.ts),
 * the players' albums (server/album.ts),
 * a log line for a page that a phone killed (server/gone.ts),
 * and the shared world everyone plays in
 * together on `/ws` (server/sharedWorld.ts). Caddy in front of it gives https and serves the page itself
 * (server/deploy/). Built by `npm run build:server` into dist-server/main.js.
 *
 * The tiles, the places, the map and the page's word are answered by a process of their
 * own when `FILES_PORT` is set (server/files.ts: this file again, started by the world's
 * process), so that their memory and their work never stop the world.
 *
 * Environment:
 *   PORT, HOST          where it listens (8080, 127.0.0.1); by its port it finds what its site lets
 *                       its players do, in the site list: server/site.ts
 *   FILES_PORT          where the files' process listens (unset: this process answers them too)
 *   TILES_CACHE_DIR     where the tiles are kept (server/.cache/tiles)
 *   CESIUM_ION_TOKEN    Cesium ion's token for Google's tiles (or GOOGLE_TILES_KEY)
 *   PLACES_DB           the places store the import writes (server/.cache/places/places.sqlite)
 *   MAP_DIR             the baked map (`npm run bake-map`): SITE_DIR/map, else ../site/map next to
 *                       this file (a deployed build), else public/map
 *   SITE_DIR            the built page (only for its map/)
 *   SEED                the shared world's randomness again (unset: a fresh one)
 *   PLAYERS_TABLE       the DynamoDB table of the players it remembers (AWS_REGION), else
 *   PLAYERS_DIR         a folder for them (server/.cache/players): server/playerStores.ts
 *   ALBUM_DIR           the pictures players took (server/.cache/album): server/album.ts
 *   DAILY_DIR           the daily paper's issues written at night (server/.cache/daily): server/dailyIssues.ts;
 *                       the city's goal is kept there too, `city.<PORT>.json`: server/cityGoals.ts
 */
import { fork } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { NET } from '../src/data/net';
import { CityKeeper } from './cityGoals';
import { missingFlags } from './collector';
import { DailyIssues } from './dailyIssues';
import { viewerOf } from './diagLog';
import { guessKey } from './guesses';
import { Files, fileServer, mapDirOf, placesDbOf, runFiles } from './files';
import type { FilesHealth, FilesWord } from './files';
import { mapIndex } from './mapFiles';
import { StoreFacts } from './placeFacts';
import { PlaceStore } from './places';
import { playerStoreOf } from './playerStores';
import { Players } from './players';
import { SharedWorld, loadWorld } from './sharedWorld';
import { siteRules } from './site';

const env = process.env;
const host = env.HOST || '127.0.0.1';
const filesPort = Number(env.FILES_PORT) || 0;
/** Set for the process that only answers the files (`runWorld` starts it). */
const FILES_ROLE = 'POLIGONA_FILES';

if (env[FILES_ROLE]) runFiles(env, filesPort, host);
else runWorld();

function runWorld(): void {
  const mapDir = mapDirOf(env);
  const world = loadWorld(mapDir);
  const known = new Players(playerStoreOf(env));
  // `SEED`: the same randomness again (`npm run smoke`, a bug to repeat); otherwise a fresh one
  const shared = new SharedWorld(world, Number(env.SEED) >>> 0 || (Math.random() * 2 ** 32) >>> 0, known, mapIndex(mapDir)?.id);
  console.log(`players: kept in ${known.store.label}`);
  // what this site lets its players do (a site to try things on: skip the hour)
  shared.game.freeHour = siteRules(Number(env.PORT) || 8080).freeHour;
  if (shared.game.freeHour) console.log('shared world: its players may skip the hour');
  // what jobs tell of the places they send you to (hours, photos…): the store, read here at once
  shared.game.places.facts = new StoreFacts(new PlaceStore({ db: placesDbOf(env) }));
  console.log(`shared world: map ${mapIndex(mapDir)?.id} from ${mapDir}`, world.stats);
  if (missingFlags().length) console.log(`world: node was started without ${missingFlags().join(' ')}: full collections of memory will come while people play (server/collector.ts)`);

  // the files: here too, for a machine with no process for them, and while that process is down
  const files = new Files(env);
  let told: FilesHealth | null = null;
  if (filesPort) {
    const start = (): void => {
      const child = fork(fileURLToPath(import.meta.url), [], { env: { ...env, [FILES_ROLE]: '1' }, execArgv: [] });
      child.on('message', (word: FilesWord) => {
        told = { tiles: word.tiles, places: word.places, diag: word.diag };
        shared.metrics.http(word.bytes, word.requests);
      });
      child.on('exit', (code, signal) => {
        told = null;
        console.log(`world: the files' process ended (${signal ?? code}): started again`);
        setTimeout(start, 1000).unref();
      });
    };
    start();
  } else files.album.start();
  const health = (req: IncomingMessage, res: ServerResponse): boolean => {
    if (req.url !== '/health') return false;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, players: shared.players, kept: { in: known.store.label, failed: known.failed }, world: shared.metrics.last, files: filesPort ? (told ? 'own process' : 'down') : 'here', ...(told ?? files.health) }));
    return true;
  };
  const server = fileServer(files, (bytes) => shared.metrics.http(bytes), health);

  // the shared world: one line per player (Caddy passes /ws through)
  // Snapshots are compressed (a phone's data plan), with small buffers: zlib's own are 16 KB, each filled
  // over many messages and so alive long enough to outlive the young generation: a megabyte a second of
  // buffers that only a full collection frees, and V8 runs one for every 64 MB of them (server/collector.ts)
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: NET.maxMessage,
    perMessageDeflate: { threshold: 512, zlibDeflateOptions: { chunkSize: 4096 }, zlibInflateOptions: { chunkSize: 1024 } },
  });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => shared.connect(ws, guessKey(String(viewerOf(req.headers, req.socket.remoteAddress).ip ?? ''))));
  });
  shared.start();
  const daily = env.DAILY_DIR || 'server/.cache/daily';
  // the city's goal of the day, kept by each world for itself beside the issues (which several worlds read)
  const city = new CityKeeper(join(daily, `city.${Number(env.PORT) || 8080}.json`), shared.game);
  city.start();
  new DailyIssues(daily, shared.game).start();

  // stopped (a deploy restarts the server): what everyone has is written before it goes
  let stopping = false;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.log(`world: ${signal}: keeping what everyone playing has, then stopping`);
    shared.stop();
    city.save();
    const late = setTimeout(() => {
      console.log('world: the store of players did not answer in time: stopping');
      process.exit(1);
    }, 10_000);
    // the browsers' last lines: 2 s at most, the players' progress is what must not wait
    const lines = Promise.race([files.log?.close(), new Promise((r) => setTimeout(r, 2000))]);
    void Promise.all([known.flush(), lines]).then(() => {
      clearTimeout(late);
      process.exit(0);
    });
  };
  process.once('SIGTERM', () => stop('SIGTERM'));
  process.once('SIGINT', () => stop('SIGINT'));

  const port = Number(env.PORT) || 8080;
  server.listen(port, host, () => {
    console.log(`poligona server on ${host}:${port}, tiles ${files.health.tiles.configured ? 'from Google' : 'from disk only (no token)'}${filesPort ? `, files on ${filesPort}` : ''}`);
  });
}
