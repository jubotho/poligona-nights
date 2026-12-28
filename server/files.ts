/**
 * What the game server answers that is not the world itself: Google's 3D tiles kept on
 * our disk (server/tiles.ts), the real places (server/places.ts), the baked map in cells
 * (server/mapFiles.ts), the players' albums (server/album.ts), a page's word that its tab was
 * killed (server/gone.ts), the address Viber checks (server/viberHook.ts), the news' pictures (server/newsPictures.ts), and the line every browser tells of itself every few seconds (server/diagLog.ts: to CloudWatch).
 *
 * On the machine these are answered by a process of their own (`FILES_PORT`, started by
 * the world's: server/main.ts). A player whose browser fills its view asks for hundreds
 * of tiles in seconds, tens of megabytes of buffers, some fetched from Google on the way;
 * in the world's process that memory made V8 collect in full every ten seconds, half a
 * second of standstill each for everyone (server/collector.ts), and took the processor
 * the world steps on. A process of its own has its own memory, its own collector and the
 * machine's other core. Without `FILES_PORT` (development, tests) the world's process
 * answers them itself, and so it does on the machine while that process is down.
 */
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIAG } from '../src/data/diagnostics';
import { GOOGLE_3D } from '../src/data/google3d';
import { AlbumFiles } from './album';
import { CloudLog, cloudWatch } from './cloudLog';
import { DiagLog } from './diagLog';
import { GoneLog } from './gone';
import { MapFiles, mapIndex } from './mapFiles';
import { PlaceStore } from './places';
import { playerStoreOf } from './playerStores';
import { TileCache } from './tiles';
import type { TilesStats } from './tiles';
import { NewsPictures } from './newsPictures';
import { viberHook } from './viberHook';

const here = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));

/** The baked map this server is on: MAP_DIR, else the built page's, else the repo's. */
export function mapDirOf(env: NodeJS.ProcessEnv): string {
  return (
    [env.MAP_DIR, env.SITE_DIR && join(env.SITE_DIR, 'map'), here('../site/map'), here('../public/map')]
      .filter((d): d is string => !!d)
      .find((d) => mapIndex(d) !== null) ?? here('../public/map')
  );
}

/** The places store the import writes: PLACES_DB, else the repo's. */
export function placesDbOf(env: NodeJS.ProcessEnv): string {
  return env.PLACES_DB || here('../server/.cache/places/places.sqlite');
}

/**
 * Where the browsers' lines go (`DIAG_LOG_GROUP`, from `diag` in sites.json): a stream of that
 * CloudWatch Logs group of this process's own, named by the site, the machine and when it
 * started; null without a group (development, tests): the lines are only counted.
 */
export function diagLogOf(env: NodeJS.ProcessEnv): CloudLog | null {
  const group = env.DIAG_LOG_GROUP;
  if (!group) return null;
  const stream = `${env.DIAG_SITE || 'site'}/${hostname()}/${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;
  return new CloudLog(cloudWatch(group, stream, env.AWS_REGION || 'eu-central-1'), { every: DIAG.log.flushEvery, keep: DIAG.log.keep, perDay: DIAG.log.perDay });
}

/** What `/health` tells of the files. */
export interface FilesHealth {
  tiles: TilesStats & { configured: boolean };
  places: boolean;
  /** The browsers' lines: taken and turned away, and where they go (written, waiting, dropped, failed writes). */
  diag: { taken: number; refused: number; log: { written: number; waiting: number; dropped: number; failures: number } | null };
}

/** What the files' process tells the world's, once a second while it answers anything. */
export interface FilesWord extends FilesHealth {
  requests: number;
  bytes: number;
}

export class Files {
  private readonly tiles: TileCache;
  private readonly places: PlaceStore;
  private readonly map: MapFiles;
  private readonly gone = new GoneLog();
  private readonly pictures: NewsPictures;
  readonly album: AlbumFiles;
  /** Where the browsers' lines go: CloudWatch, or nowhere. */
  readonly log: CloudLog | null;
  private readonly diag: DiagLog;

  constructor(env: NodeJS.ProcessEnv) {
    this.tiles = new TileCache({
      cacheDir: env.TILES_CACHE_DIR || here('../server/.cache/tiles'),
      ionToken: env.CESIUM_ION_TOKEN || undefined,
      googleKey: env.GOOGLE_TILES_KEY || undefined,
      ionAsset: GOOGLE_3D.ion.asset,
      rootDays: GOOGLE_3D.server.rootDays,
      sessionHours: GOOGLE_3D.server.sessionHours,
      browserDays: GOOGLE_3D.cacheDays,
    });
    this.places = new PlaceStore({ db: placesDbOf(env) });
    this.map = new MapFiles(mapDirOf(env));
    this.album = new AlbumFiles({ dir: env.ALBUM_DIR || here('../server/.cache/album'), players: playerStoreOf(env) });
    this.pictures = new NewsPictures(env.NEWS_PICTURES);
    const log = (this.log = diagLogOf(env));
    this.diag = new DiagLog(log ? (line) => log.push(line) : null, env.DIAG_SITE || 'dev');
  }

  get health(): FilesHealth {
    const log = this.log;
    return {
      tiles: { configured: this.tiles.configured, ...this.tiles.stats },
      places: this.places.available,
      diag: { taken: this.diag.taken, refused: this.diag.refused, log: log && { written: log.written, waiting: log.waiting, dropped: log.dropped, failures: log.failures } },
    };
  }

  /** Answers a request for a tile, a place, a piece of the map, a picture of an album, a page's last word or its line; false for any other. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    return (
      (await this.tiles.handle(req, res)) ||
      (await this.places.handle(req, res)) ||
      (await this.map.handle(req, res)) ||
      (await this.album.handle(req, res)) ||
      (await this.gone.handle(req, res)) ||
      viberHook(req, res) ||
      (await this.pictures.handle(req, res)) ||
      (await this.diag.handle(req, res))
    );
  }
}

/**
 * An http server that answers the files, and whatever `other` answers besides (the world's
 * process: `/health`). `served` hears of every answer and how long it was.
 */
export function fileServer(files: Files, served: (bytes: number) => void, other?: (req: IncomingMessage, res: ServerResponse) => boolean): Server {
  return createServer((req, res) => {
    // what went out on this line for this request (one at a time on a line: Caddy does not pipeline)
    const sent = req.socket.bytesWritten;
    res.on('finish', () => served(req.socket.bytesWritten - sent));
    void (async () => {
      if (await files.handle(req, res)) return;
      if (other?.(req, res)) return;
      res.writeHead(404).end();
    })().catch((err: unknown) => {
      console.error(err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
}

/** The files' process: answers on `port`, and tells the world's process what it answered. */
export function runFiles(env: NodeJS.ProcessEnv, port: number, host: string): void {
  const files = new Files(env);
  files.album.start();
  let requests = 0,
    bytes = 0;
  fileServer(files, (n) => {
    requests++;
    bytes += n;
  }).listen(port, host, () => console.log(`poligona files on ${host}:${port}, tiles ${files.health.tiles.configured ? 'from Google' : 'from disk only (no token)'}`));
  setInterval(() => {
    const word: FilesWord = { ...files.health, requests, bytes };
    requests = bytes = 0;
    process.send?.(word);
  }, 1000);
  // the world's process is gone, or the machine stops the site: so is this one, its last lines written first (2 s at most)
  const end = (): void => void Promise.race([files.log?.close(), new Promise((r) => setTimeout(r, 2000))]).finally(() => process.exit(0));
  process.on('disconnect', end);
  process.on('SIGTERM', end);
}
