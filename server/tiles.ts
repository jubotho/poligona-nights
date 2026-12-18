/**
 * Google's Photorealistic 3D Tiles, kept on our server's disk.
 *
 * The page asks only us, at the paths Google's tilesets name (`/v1/3dtiles/...`), so a
 * tileset's links need no rewriting: they are absolute paths and land here. We hold the
 * Cesium ion token (or Google's own key); the browser never sees it.
 *
 * - A tile already on disk is served from disk: nobody else is asked.
 * - A tile that is not needs a live session: one opened less than `sessionHours` ago (by
 *   this server or another on the same disk) is used, else one is opened (Google's
 *   root.json fetched once for all the tiles waiting). When Google refuses the tile as
 *   stale (400/401/403) a new session is opened, once for all, and it is asked again.
 *   At most one session a minute and `MAX_SESSIONS_A_DAY` a day.
 * - Only tiles a tileset on our disk names are fetched: nobody can walk the planet
 *   through our sessions with paths of their own.
 * - What a tileset says is kept without its session tokens, so its links stay the same
 *   from one session to the next and the browser's cache keeps working.
 * - root.json is fetched again after `rootDays`, so Google's newer photos come in.
 *
 * The same handler runs in the game server (server/main.ts) and in Vite's dev server
 * (vite.config.ts).
 */
import type { Dirent } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';

export const TILES_PREFIX = '/v1/3dtiles/';
const GOOGLE = 'https://tile.googleapis.com';
const ROOT = 'root.json';
/** The live session, shared by the servers on one disk; under a dot folder, never served. */
const SESSION_FILE = '.state/session.json';
/** Google or ion not answering within this long is an error, not a wait. */
const UPSTREAM_MS = 20_000;
/** However many tiles are refused at once, a new session at most this often… */
const MIN_SESSION_GAP_MS = 60_000;
/** …and at most this many a day (each one counts against the plan). */
const MAX_SESSIONS_A_DAY = 100;
/** What a tile's path may hold: Google's are base64url names under datasets/…/files/. */
const SAFE_PATH = /^[A-Za-z0-9._~=\-/]+$/;

export interface TilesConfig {
  /** Where the tiles are kept, shared by every server on the machine. */
  cacheDir: string;
  /** Cesium ion token: Google's tiles come from ion's asset depot (`ionAsset`). */
  ionToken?: string;
  ionAsset: number;
  /** Google's own Map Tiles API key, used when there is no ion token. */
  googleKey?: string;
  /** Days before root.json (and with it Google's newer photos) is fetched again. */
  rootDays: number;
  /** Hours a session is used before a new one is opened. */
  sessionHours: number;
  /** Seconds the browser may keep a tile (its Cache-Control). */
  browserDays: number;
  /** For tests. */
  fetch?: typeof fetch;
  now?: () => number;
}

export interface TilesStats {
  hits: number;
  misses: number;
  sessions: number;
  failures: number;
}

interface Session {
  key: string;
  id: string;
  at: number;
}

/** A tileset's text without session tokens and with Google's host dropped from its links. */
export function stripSessions(text: string): string {
  return text
    .replaceAll(`${GOOGLE}${TILES_PREFIX}`, TILES_PREFIX)
    .replace(/\?session=[^&"\\]*&/g, '?')
    .replace(/[?&]session=[^&"\\]*/g, '');
}

/** The tile paths a tileset names (relative to `/v1/3dtiles/`, without their query). */
export function refsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\/v1\/3dtiles\/([A-Za-z0-9._~=\-/]+)/g)) out.push(m[1]!);
  return out;
}

function sessionIn(text: string): string | null {
  const m = /[?&]session=([^&"\\]+)/.exec(text);
  return m ? m[1]! : null;
}

/**
 * How long the browser's HTTP cache may keep a tile. A model (.glb) never changes: kept
 * `browserDays`. A tileset (.json) names the tiles below it, which only a server whose
 * disk holds that tileset will fetch: kept a day, never as immutable, so a browser does
 * not go on asking a new disk for what an old one named (the service worker keeps them
 * for `cacheDays` itself, `public/google-tiles-sw.js`). For the same reason a cache between
 * the browser and us (the CDN) keeps no tileset (`s-maxage=0`): it checks with us each time.
 */
export function cacheControl(path: string, browserDays: number): string {
  if (path.endsWith('.json')) return 'public, max-age=86400, s-maxage=0';
  return `public, max-age=${Math.round(browserDays * 86400)}, immutable`;
}

function contentType(path: string): string {
  if (path.endsWith('.json')) return 'application/json';
  if (path.endsWith('.glb')) return 'model/gltf-binary';
  return 'application/octet-stream';
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class TileCache {
  readonly stats: TilesStats = { hits: 0, misses: 0, sessions: 0, failures: 0 };
  private readonly cfg: TilesConfig;
  private readonly get: typeof fetch;
  private readonly now: () => number;
  private live: Session | null = null;
  private opening: Promise<Session> | null = null;
  private apiKey: string | null = null;
  private readonly inFlight = new Map<string, Promise<Buffer>>();
  /** Every tile path a tileset on our disk names: only those are ever fetched from Google. */
  private referenced: Set<string> | null = null;
  private indexing: Promise<Set<string>> | null = null;
  /** When the sessions opened today were opened (for the daily cap). */
  private opened: number[] = [];

  constructor(cfg: TilesConfig) {
    this.cfg = cfg;
    this.get = cfg.fetch ?? fetch;
    this.now = cfg.now ?? Date.now;
  }

  /** Has a way to reach Google: a token or a key. */
  get configured(): boolean {
    return !!(this.cfg.ionToken || this.cfg.googleKey);
  }

  /** Answer a request under `/v1/3dtiles/`; false when it is not one of ours. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!url.pathname.startsWith(TILES_PREFIX)) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return true;
    }
    const path = url.pathname.slice(TILES_PREFIX.length);
    try {
      const body = await this.tile(path);
      res.writeHead(200, {
        'Content-Type': contentType(path),
        'Content-Length': body.length,
        'Cache-Control': cacheControl(path, this.cfg.browserDays),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 502;
      if (status >= 500) this.stats.failures++;
      res.writeHead(status, { 'Content-Type': 'text/plain' }).end(err instanceof Error ? err.message : 'error');
    }
    return true;
  }

  /** A tile's bytes, from disk or (once, however many ask at a time) from Google. */
  async tile(path: string): Promise<Buffer> {
    // `.state/` (the session) and half-written files are never served
    if (!SAFE_PATH.test(path) || path.endsWith('.tmp') || path.split('/').some((p) => p === '' || p.startsWith('.'))) {
      throw new HttpError(400, 'bad tile path');
    }
    const file = join(this.cfg.cacheDir, path);
    const kept = await this.fromDisk(file, path === ROOT ? this.cfg.rootDays : Infinity);
    if (kept) {
      this.stats.hits++;
      return kept;
    }
    let pending = this.inFlight.get(path);
    if (!pending) {
      pending = (path === ROOT ? this.refreshRoot(file) : this.download(path)).finally(() => this.inFlight.delete(path));
      this.inFlight.set(path, pending);
      this.stats.misses++;
    }
    return pending;
  }

  /** root.json anew (a session opened); the old copy when Google or ion cannot be reached. */
  private async refreshRoot(file: string): Promise<Buffer> {
    try {
      await this.openSession(null);
    } catch (err) {
      const old = await this.fromDisk(file, Infinity);
      if (old) return old;
      throw err;
    }
    const body = await this.fromDisk(file, Infinity);
    if (!body) throw new HttpError(502, 'root.json was not kept');
    return body;
  }

  private async fromDisk(file: string, maxDays: number): Promise<Buffer | null> {
    try {
      if (maxDays !== Infinity) {
        const s = await stat(file);
        if (this.now() - s.mtimeMs > maxDays * 86400e3) return null;
      }
      return await readFile(file);
    } catch {
      return null;
    }
  }

  private async keep(path: string, body: Buffer): Promise<void> {
    const file = join(this.cfg.cacheDir, path);
    await mkdir(dirname(file), { recursive: true });
    // written aside and moved in: several servers share the folder, none sees half a tile
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, body);
    await rename(tmp, file);
    if (path.endsWith('.json') && this.referenced) for (const r of refsIn(body.toString('utf8'))) this.referenced.add(r);
  }

  /** The tile paths named by the tilesets on our disk, read once, then kept up as tilesets come in. */
  private index(): Promise<Set<string>> {
    if (this.referenced) return Promise.resolve(this.referenced);
    this.indexing ??= (async () => {
      const refs = new Set<string>();
      const walk = async (dir: string): Promise<void> => {
        let names: Dirent[];
        try {
          names = await readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const d of names) {
          if (d.name.startsWith('.')) continue;
          const full = join(dir, d.name);
          if (d.isDirectory()) await walk(full);
          else if (d.name.endsWith('.json')) for (const r of refsIn(await readFile(full, 'utf8').catch(() => ''))) refs.add(r);
        }
      };
      await walk(this.cfg.cacheDir);
      return (this.referenced = refs);
    })().finally(() => (this.indexing = null));
    return this.indexing;
  }

  private async download(path: string): Promise<Buffer> {
    // only what a tileset we hold names: no stranger walks the planet through our sessions
    if (!(await this.index()).has(path)) throw new HttpError(404, 'no tileset of ours names this tile');
    const ask = async (s: Session): Promise<Response> =>
      this.get(`${GOOGLE}${TILES_PREFIX}${path}?key=${encodeURIComponent(s.key)}&session=${encodeURIComponent(s.id)}`, { signal: AbortSignal.timeout(UPSTREAM_MS) });
    const used = await this.openSession(undefined);
    let res = await ask(used);
    // refused because the session went stale (not missing, not too many requests): renew it,
    // unless another tile has renewed it meanwhile, and ask once more
    if (res.status === 400 || res.status === 401 || res.status === 403) res = await ask(await this.openSession(used));
    if (!res.ok) throw new HttpError(res.status === 404 ? 404 : res.status === 429 ? 503 : 502, `Google answered ${res.status} for a tile`);
    let body: Buffer = Buffer.from(await res.arrayBuffer());
    if (path.endsWith('.json')) body = Buffer.from(stripSessions(body.toString('utf8')));
    await this.keep(path, body);
    return body;
  }

  /**
   * The session tiles are fetched with. `undefined`: the live one while it is young (ours,
   * or one another server on this disk opened), else a new one. A session: it was refused,
   * so a new one unless that one is no longer the live one. `null`: a new one, for
   * root.json. Never more than one a minute, nor `MAX_SESSIONS_A_DAY` a day.
   */
  private async openSession(stale: Session | null | undefined): Promise<Session> {
    const young = (s: Session | null): s is Session => !!s && this.now() - s.at < this.cfg.sessionHours * 3600e3;
    if (stale === undefined && !young(this.live)) {
      const kept = await this.keptSession();
      if (young(kept)) this.live = kept;
    }
    if (stale === undefined && young(this.live)) return this.live;
    if (stale && this.live && this.live.id !== stale.id) return this.live;
    if (this.live && this.now() - this.live.at < MIN_SESSION_GAP_MS) return this.live;
    if (!this.configured) throw new HttpError(503, 'no Cesium ion token or Google key on this server');
    this.opened = this.opened.filter((t) => this.now() - t < 86400e3);
    if (this.opened.length >= MAX_SESSIONS_A_DAY) throw new HttpError(503, 'too many sessions today');
    this.opening ??= (async () => {
      this.opened.push(this.now());
      const root = (key: string): Promise<Response> =>
        this.get(`${GOOGLE}${TILES_PREFIX}${ROOT}?key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(UPSTREAM_MS) });
      let res = await root(await this.key(false));
      // the key itself is refused (Cesium ion may have changed it): ask ion again, once
      if ((res.status === 400 || res.status === 401 || res.status === 403) && this.cfg.ionToken) res = await root(await this.key(true));
      if (!res.ok) throw new HttpError(502, `Google answered ${res.status} for root.json`);
      const text = await res.text();
      const id = sessionIn(text);
      if (!id) throw new HttpError(502, 'root.json names no session');
      await this.keep(ROOT, Buffer.from(stripSessions(text)));
      if (this.referenced) for (const r of refsIn(text)) this.referenced.add(r);
      this.stats.sessions++;
      const s = (this.live = { key: await this.key(false), id, at: this.now() });
      await this.keep(SESSION_FILE, Buffer.from(JSON.stringify(s))).catch(() => {});
      return s;
    })().finally(() => (this.opening = null));
    return this.opening;
  }

  /** A session another server on this disk (or this one before a restart) opened. */
  private async keptSession(): Promise<Session | null> {
    try {
      const s = JSON.parse(await readFile(join(this.cfg.cacheDir, SESSION_FILE), 'utf8')) as Session;
      return typeof s.key === 'string' && typeof s.id === 'string' && typeof s.at === 'number' ? s : null;
    } catch {
      return null;
    }
  }

  /** Google's key: our own, or the one Cesium ion hands out for its asset. */
  private async key(renew: boolean): Promise<string> {
    if (this.cfg.googleKey && !this.cfg.ionToken) return this.cfg.googleKey;
    if (this.apiKey && !renew) return this.apiKey;
    const res = await this.get(`https://api.cesium.com/v1/assets/${this.cfg.ionAsset}/endpoint?access_token=${encodeURIComponent(this.cfg.ionToken ?? '')}`, {
      signal: AbortSignal.timeout(UPSTREAM_MS),
    });
    if (!res.ok) throw new HttpError(502, `Cesium ion answered ${res.status}`);
    const json = (await res.json()) as { options?: { url?: string }; url?: string };
    const root = json.options?.url ?? json.url ?? '';
    const key = root ? new URL(root).searchParams.get('key') : null;
    if (!key) throw new HttpError(502, 'Cesium ion named no Google key');
    return (this.apiKey = key);
  }
}
