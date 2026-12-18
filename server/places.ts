/**
 * The places store, read-only, at `/api/places/...` (the import, scripts/places/,
 * writes it on the same machine; Caddy serves the photos at `/photos/...`).
 *
 *   GET /api/places/near?x=&y=&r=&kind=a,b&group=g&limit=   nearest first, within r metres
 *   GET /api/places/place/<id>                                one place
 *   GET /api/places/all?page=&size=                            the whole area, in pages
 *   GET /api/places/meta                                       when it was built, counts
 *   GET /api/places/progress                                   how far the import's last run is
 *
 * Positions are game metres from the world origin (`PlaceRecord`). The file is opened
 * when first asked for and opened again when the import has replaced it; without one
 * every answer is 503 and the game falls back to its baked map.
 * In development Vite's server answers the same (vite.config.ts), photos too.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PlaceRecord } from '../src/world/placeRecord';

export const PLACES_PREFIX = '/api/places/';
const PHOTOS_PREFIX = '/photos/';
/** How often to look whether the import replaced the file. */
const RECHECK_MS = 10_000;
const MAX_RADIUS = 3000;
const MAX_LIMIT = 200;
const MAX_PAGE = 1000;
/** Seconds the browser may keep an answer: places change only when the import runs. */
const BROWSER_SECONDS = 3600;

export interface PlacesConfig {
  /** The SQLite file the import writes. */
  db: string;
  /** Development only: serve `/photos/...` from here (Caddy does it on the server). */
  photosDir?: string;
}

export class PlaceStore {
  private db: DatabaseSync | null = null;
  private opened = 0;
  private checked = 0;

  constructor(private readonly cfg: PlacesConfig) {}

  /** The database, opened again when the file changed; null when there is none. */
  private open(): DatabaseSync | null {
    const now = Date.now();
    if (this.db && now - this.checked < RECHECK_MS) return this.db;
    this.checked = now;
    if (!existsSync(this.cfg.db)) {
      this.close();
      return null;
    }
    const mtime = statSync(this.cfg.db).mtimeMs;
    if (this.db && mtime === this.opened) return this.db;
    this.close();
    this.db = new DatabaseSync(this.cfg.db, { readOnly: true });
    this.opened = mtime;
    return this.db;
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  /** Which build of the store is open (the file's time), 0 when there is none: a new one after the import replaced it. */
  get version(): number {
    return this.open() ? this.opened : 0;
  }

  get available(): boolean {
    return this.open() !== null;
  }

  /** One place's record, read at once (the world's facts, server/placeFacts.ts); null when there is none or no store. */
  record(id: string): PlaceRecord | null {
    const row = this.open()?.prepare('SELECT data FROM places WHERE id = ?').get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as PlaceRecord) : null;
  }

  /** Answers `/api/places/...` (and `/photos/...` when given a folder); false for any other path. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://local');
    if (this.cfg.photosDir && url.pathname.startsWith(PHOTOS_PREFIX)) return this.photo(url.pathname.slice(PHOTOS_PREFIX.length), res);
    if (!url.pathname.startsWith(PLACES_PREFIX)) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'GET only' });
    // the import writes it beside the store, also while there is no store yet
    if (url.pathname === `${PLACES_PREFIX}progress`) {
      const file = join(dirname(this.cfg.db), 'progress.json');
      return existsSync(file) ? sendRaw(res, 200, readFileSync(file, 'utf8'), 0) : send(res, 404, { error: 'the import has not run here' });
    }
    const db = this.open();
    if (!db) return send(res, 503, { error: 'no places store yet' }, 0);
    const [what, ...rest] = url.pathname.slice(PLACES_PREFIX.length).split('/');
    const q = url.searchParams;
    switch (what) {
      case 'near': {
        const x = Number(q.get('x'));
        const y = Number(q.get('y'));
        const r = Math.min(MAX_RADIUS, Number(q.get('r') ?? 300));
        const limit = Math.min(MAX_LIMIT, Math.max(1, Number(q.get('limit') ?? 20)));
        if (![x, y, r, limit].every(Number.isFinite) || r <= 0) return send(res, 400, { error: 'x, y (metres), r (metres) and limit must be numbers' });
        const kinds = (q.get('kind') ?? '').split(',').filter(Boolean);
        const group = q.get('group');
        let sql = 'SELECT data, x, y FROM places WHERE x BETWEEN ? AND ? AND y BETWEEN ? AND ?';
        const args: (string | number)[] = [x - r, x + r, y - r, y + r];
        if (kinds.length) {
          sql += ` AND kind IN (${kinds.map(() => '?').join(',')})`;
          args.push(...kinds);
        }
        if (group) {
          sql += ' AND grp = ?';
          args.push(group);
        }
        if (q.get('photo') === '1') sql += ' AND photos > 0';
        const rows = db.prepare(sql).all(...args) as { data: string; x: number; y: number }[];
        const places = rows
          .map((row) => ({ row, d: Math.hypot(row.x - x, row.y - y) }))
          .filter((p) => p.d <= r)
          .sort((a, b) => a.d - b.d)
          .slice(0, limit)
          .map((p) => ({ ...(JSON.parse(p.row.data) as object), metres: Math.round(p.d) }));
        return send(res, 200, { places });
      }
      case 'place': {
        const row = db.prepare('SELECT data FROM places WHERE id = ?').get(decodeURIComponent(rest.join('/'))) as { data: string } | undefined;
        return row ? sendRaw(res, 200, row.data) : send(res, 404, { error: 'no such place' });
      }
      case 'all': {
        const size = Math.min(MAX_PAGE, Math.max(1, Number(q.get('size') ?? 500)));
        const page = Math.max(0, Number(q.get('page') ?? 0));
        if (!Number.isInteger(size) || !Number.isInteger(page)) return send(res, 400, { error: 'page and size must be whole numbers' });
        const total = (db.prepare('SELECT COUNT(*) AS n FROM places').get() as { n: number }).n;
        const rows = db.prepare('SELECT data FROM places ORDER BY id LIMIT ? OFFSET ?').all(size, page * size) as { data: string }[];
        return sendRaw(res, 200, `{"total":${total},"page":${page},"size":${size},"places":[${rows.map((r) => r.data).join(',')}]}`);
      }
      case 'meta': {
        const rows = db.prepare('SELECT key, value FROM meta').all() as { key: string; value: string }[];
        return send(res, 200, Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])), 60);
      }
      default:
        return send(res, 404, { error: 'near, place/<id>, all, meta or progress' });
    }
  }

  private photo(name: string, res: ServerResponse): boolean {
    const file = join(this.cfg.photosDir!, name);
    if (!/^[A-Za-z0-9_-]+\.webp$/.test(name) || !existsSync(file)) {
      res.writeHead(404).end();
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': `public, max-age=${BROWSER_SECONDS}` });
    createReadStream(file).pipe(res);
    return true;
  }
}

function sendRaw(res: ServerResponse, status: number, body: string, maxAge = BROWSER_SECONDS): true {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' });
  res.end(body);
  return true;
}

function send(res: ServerResponse, status: number, body: unknown, maxAge = status === 200 ? BROWSER_SECONDS : 0): true {
  return sendRaw(res, status, JSON.stringify(body), maxAge);
}
