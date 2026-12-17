/**
 * The baked map as the page asks for it: `/api/map/index.json` and
 * `/api/map/c/<cx>_<cy>.json`, from the folder `npm run bake-map` wrote (src/world/MapData.ts).
 * The game server answers from the very folder its own world was read from, so a browser
 * and its server always hold one map. A cell asked for with the map's id (`?v=`) never
 * changes and is kept by the browser for good; the index is always asked again.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { joinCells, readable } from '../src/world/MapData';
import type { CellRows, DecodeOptions, MapData, MapIndex } from '../src/world/MapData';

const CELL = /^\/api\/map\/c\/(-?\d+_-?\d+)\.json$/;

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** The index of the baked map in `dir`, or null when there is none. */
export function mapIndex(dir: string): MapIndex | null {
  const index = readJson<MapIndex>(join(dir, 'index.json'));
  return readable(index) ? index : null;
}

/** The whole baked map from `dir` (the game server holds all of it); null when it is not there or not whole. */
export function readMap(dir: string, opts: DecodeOptions = {}): { index: MapIndex; data: MapData } | null {
  const index = mapIndex(dir);
  if (!index) return null;
  const cells: CellRows[] = [];
  for (const key of index.cells) {
    const cell = readJson<CellRows>(join(dir, 'c', `${key}.json`));
    if (!cell) return null;
    cells.push(cell);
  }
  return { index, data: joinCells(index, cells, opts) };
}

export class MapFiles {
  /** The map's id as last read, and when (ms): the index is read again every few seconds, not for every cell. */
  private known = { id: '', at: 0 };

  constructor(private readonly dir: string) {}

  private id(): string {
    const now = Date.now();
    if (now - this.known.at > 5000) this.known = { id: mapIndex(this.dir)?.id ?? '', at: now };
    return this.known.id;
  }

  /** Answers a request for the map; false when the request is for something else. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://x');
    if (!url.pathname.startsWith('/api/map/')) return false;
    const cell = CELL.exec(url.pathname);
    const whole = url.pathname === '/api/map/overview.json';
    const file = url.pathname === '/api/map/index.json' ? 'index.json' : whole ? 'overview.json' : cell ? join('c', `${cell[1]}.json`) : null;
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return true;
    }
    let body: Buffer;
    try {
      body = await readFile(join(this.dir, file));
    } catch {
      res.writeHead(404, { 'Cache-Control': 'no-store' }).end();
      return true;
    }
    // a piece asked for under another bake's id (a page opened before a deploy) is refused: cells of
    // two bakes do not fit together, and the page loads itself again on this answer
    const v = url.searchParams.get('v');
    if (file !== 'index.json' && v !== null && v !== this.id()) {
      res.writeHead(409, { 'Cache-Control': 'no-store' }).end();
      return true;
    }
    // a cell (or the overview) under its map's id is that for good; anything else is asked again
    const fixed = (cell || whole) && v !== null;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': body.length,
      'Cache-Control': fixed ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }
}
