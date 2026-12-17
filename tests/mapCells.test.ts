/**
 * The baked map (src/world/MapData.ts, MapBake.ts): the world is built once, cut into
 * cells, and read back whole (the game server) or a few cells at a time (a browser).
 * However it is read, it must be the world the bake built.
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { M, Rng } from '../src/core/math';
import { MAP_CELLS } from '../src/data/map';
import { QUESTS } from '../src/data/quests';
import { WORLD_CONFIG } from '../src/data/world';
import { MapFiles, readMap } from '../server/mapFiles';
import { bakeMap } from '../src/world/MapBake';
import type { BakedMap, BakeInput } from '../src/world/MapBake';
import { cellKey, decodeCell, joinCells } from '../src/world/MapData';
import { parseOsm } from '../src/world/OsmParser';
import { photoExtras } from '../src/world/Imagery';
import { WorldMap } from '../src/world/WorldMap';

const read = <T>(name: string): T => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/map/${name}`, import.meta.url)), 'utf8')) as T;
const input = (): BakeInput => ({ osm: read('osm.json'), cars: read('cars.json'), canopy: read('canopy.json'), cell: MAP_CELLS.size });

let baked: BakedMap;
/** The world as the bake built it from the raw data, and as the game server reads it back from the cells. */
let built: WorldMap;
let whole: WorldMap;

beforeAll(() => {
  const inp = input();
  baked = bakeMap(inp);
  built = new WorldMap(parseOsm(inp.osm), 'baked', photoExtras(inp.cars, inp.canopy));
  whole = WorldMap.fromData(joinCells(baked.index, [...baked.cells.values()]));
});

/** Points all over the map, the same every run. */
function samples(n: number): { x: number; y: number }[] {
  const rng = new Rng(7);
  const b = baked.index.bounds;
  return Array.from({ length: n }, () => ({ x: b.minX + (b.maxX - b.minX) * rng.next(), y: b.minY + (b.maxY - b.minY) * rng.next() }));
}

describe('the baked map', () => {
  it('is cut into cells that cover the map and nothing far outside it', () => {
    const size = baked.index.cell * M;
    const e = baked.index.extent;
    expect(baked.index.cells.length).toBe(baked.cells.size);
    for (const key of baked.index.cells) {
      const [cx, cy] = key.split('_').map(Number) as [number, number];
      expect((cx + 1) * size, key).toBeGreaterThan(e.minX);
      expect(cx * size, key).toBeLessThan(e.maxX);
      expect((cy + 1) * size, key).toBeGreaterThan(e.minY);
      expect(cy * size, key).toBeLessThan(e.maxY);
    }
    // every cell is small enough to come over a phone's line in a moment
    for (const [key, rows] of baked.cells) expect(JSON.stringify(rows).length, key).toBeLessThan(400_000);
    expect(baked.index.districts.length).toBeGreaterThan(3);
  });

  it('bakes the same cells from the same data, under the same id', () => {
    const again = bakeMap(input());
    expect(again.index.id).toBe(baked.index.id);
    expect(again.index.cells).toEqual(baked.index.cells);
  });

  it('read back whole, holds everything the bake built, in the same order', () => {
    expect(whole.roads.length).toBe(built.roads.length);
    expect(whole.buildings.length).toBe(built.buildings.length);
    // (a zone that lies wholly outside the map is in no cell: nobody can reach it)
    const e = built.extent;
    const reaches = (a: { bbox: { minX: number; minY: number; maxX: number; maxY: number } }): boolean => a.bbox.maxX >= e.minX && a.bbox.minX <= e.maxX && a.bbox.maxY >= e.minY && a.bbox.minY <= e.maxY;
    const held = new Set(whole.areas.map((a) => a.id));
    expect(whole.areas.map((a) => a.id)).toEqual(built.areas.filter((a) => held.has(a.id)).map((a) => a.id));
    for (const a of built.areas) if (reaches(a)) expect(held.has(a.id), `area ${a.id}`).toBe(true);
    expect(whole.landmarks.map((l) => l.name)).toEqual(built.landmarks.map((l) => l.name));
    expect(whole.landmarks.map((l) => l.indoor)).toEqual(built.landmarks.map((l) => l.indoor));
    expect(whole.parkingSpots.length).toBe(built.parkingSpots.length);
    expect(whole.parkingSpots.filter((p) => p.photo).length).toBeGreaterThan(5000);
    expect(whole.crowns.length).toBe(built.crowns.length);
    expect(whole.streetLamps.length).toBe(built.streetLamps.length);
    whole.roads.forEach((r, i) => {
      const o = built.roads[i]!;
      expect(r.id).toBe(i);
      expect([r.name, r.cls, r.oneway, r.drivable, r.traffic, r.lanes, r.pts.length]).toEqual([o.name, o.cls, o.oneway, o.drivable, o.traffic, o.lanes, o.pts.length]);
    });
    // a baked coordinate keeps a tenth of a px (7 mm); the middle of a thin footprint moves a little more
    const far = Math.max(...whole.buildings.map((b, i) => Math.hypot(b.center.x - built.buildings[i]!.center.x, b.center.y - built.buildings[i]!.center.y)));
    expect(far).toBeLessThan(1);
  });

  it('read back whole, is the same road network: junctions, the core, what traffic may use', () => {
    for (const [a, b] of [[whole.nav, built.nav], [whole.pedNav, built.pedNav]] as const) {
      expect(a.nodes.length).toBe(b.nodes.length);
      expect(a.edges.length).toBe(b.edges.length);
      expect(a.nodes.filter((n) => n.core).length).toBe(b.nodes.filter((n) => n.core).length);
      expect(a.edges.filter((e) => e.traffic).length).toBe(b.edges.filter((e) => e.traffic).length);
    }
  });

  it('read back whole, answers as the built world does: walls, ground, the nearest street', () => {
    let walls = 0;
    for (const p of samples(1500)) {
      const inside = whole.isInsideBuilding(p.x, p.y);
      if (inside) walls++;
      // right on a wall's line a tenth of a px may tip it: only count clear disagreements
      if (inside !== built.isInsideBuilding(p.x, p.y)) expect(built.circleVsBuildings(p.x, p.y, 0.5, { nx: 0, ny: 0, depth: 0, building: null }) || whole.circleVsBuildings(p.x, p.y, 0.5, { nx: 0, ny: 0, depth: 0, building: null })).toBe(true);
      expect(Math.abs(whole.roadClearance(p.x, p.y) - built.roadClearance(p.x, p.y))).toBeLessThan(0.3);
      const a = whole.nearestRoad(p.x, p.y),
        b = built.nearestRoad(p.x, p.y);
      expect(a?.road.name).toBe(b?.road.name);
    }
    expect(walls).toBeGreaterThan(50);
  });

  it('puts every place of the story where the built world puts it', () => {
    const specs = [...QUESTS.map((q) => q.payphone), WORLD_CONFIG.playerStart, ...WORLD_CONFIG.pickups.map((p) => p.at)];
    for (const spec of specs) {
      const a = whole.resolveAnchor(spec),
        b = built.resolveAnchor(spec);
      expect(Math.hypot(a.x - b.x, a.y - b.y), JSON.stringify(spec)).toBeLessThan(0.5);
      expect(a.label).toBe(b.label);
    }
  });
});

describe('a streamed map (a browser in the shared world)', () => {
  const streamed = (keys: Iterable<string>): WorldMap => {
    const w = WorldMap.streamed(baked.index);
    for (const k of keys) w.addCell(k, decodeCell(baked.cells.get(k)!));
    return w;
  };
  /** The cells within `r` cells of the one holding the player's start. */
  const round = (r: number): string[] => {
    const start = whole.resolveAnchor(WORLD_CONFIG.playerStart);
    const size = baked.index.cell * M;
    const cx = Math.floor(start.x / size),
      cy = Math.floor(start.y / size);
    const keys: string[] = [];
    for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) if (baked.cells.has(cellKey(x, y))) keys.push(cellKey(x, y));
    return keys;
  };

  it('holds a street that crosses cells once, and answers as the whole map does where it is loaded', () => {
    const keys = round(2);
    const w = streamed(keys);
    expect(w.partial).toBe(true);
    expect(new Set(w.roads.map((r) => r.id)).size).toBe(w.roads.length);
    expect(new Set(w.buildings.map((b) => b.id)).size).toBe(w.buildings.length);
    expect(w.roads.length).toBeLessThan(whole.roads.length * 0.7);
    // well inside what is loaded (one cell in from its edge) every answer is the whole map's
    const size = baked.index.cell * M;
    const start = whole.resolveAnchor(WORLD_CONFIG.playerStart);
    const rng = new Rng(11);
    for (let i = 0; i < 800; i++) {
      const x = start.x + (rng.next() - 0.5) * 2 * size,
        y = start.y + (rng.next() - 0.5) * 2 * size;
      expect(w.isInsideBuilding(x, y)).toBe(whole.isInsideBuilding(x, y));
      expect(w.roadClearance(x, y)).toBeCloseTo(whole.roadClearance(x, y), 6);
      expect(w.groundAt(x, y)).toBe(whole.groundAt(x, y));
      expect(w.streetNameAt(x, y)).toBe(whole.streetNameAt(x, y));
    }
    expect(w.lampsNear(start.x, start.y, 200 * M).length).toBe(whole.lampsNear(start.x, start.y, 200 * M).length);
    expect(w.districtAt(whole.bounds.minX + 10, whole.bounds.minY + 10)).toBe(whole.districtAt(whole.bounds.minX + 10, whole.bounds.minY + 10));
  });

  it('answers the same whatever order its cells came in', () => {
    const keys = round(1);
    const a = streamed(keys),
      b = streamed([...keys].reverse());
    const start = whole.resolveAnchor(WORLD_CONFIG.playerStart);
    const rng = new Rng(3);
    for (let i = 0; i < 400; i++) {
      const x = start.x + (rng.next() - 0.5) * 500 * M,
        y = start.y + (rng.next() - 0.5) * 500 * M;
      expect(a.groundAt(x, y)).toBe(b.groundAt(x, y));
      expect(a.isInsideBuilding(x, y)).toBe(b.isInsideBuilding(x, y));
    }
  });

  it('lets cells go: what only they held leaves, what a neighbour still holds stays', () => {
    const keys = round(1);
    const w = streamed(keys);
    const rev = w.rev;
    const start = whole.resolveAnchor(WORLD_CONFIG.playerStart);
    const lampsBefore = w.lampsNear(start.x, start.y, 3000 * M).length;
    expect(lampsBefore).toBe(w.streetLamps.length);
    const [first, ...rest] = keys;
    w.removeCell(first!);
    expect(w.rev).toBeGreaterThan(rev);
    expect(w.hasCell(first!)).toBe(false);
    // the same as never having loaded it
    const fresh = streamed(rest);
    expect(w.roads.map((r) => r.id).sort((p, q) => p - q)).toEqual(fresh.roads.map((r) => r.id).sort((p, q) => p - q));
    expect(w.buildings.length).toBe(fresh.buildings.length);
    expect(w.parkingSpots.length).toBe(fresh.parkingSpots.length);
    expect(w.crowns.length).toBe(fresh.crowns.length);
    expect(w.lampsNear(start.x, start.y, 3000 * M).length).toBe(fresh.streetLamps.length);
    for (const k of rest) w.removeCell(k);
    expect([w.roads.length, w.buildings.length, w.areas.length, w.landmarks.length, w.parkingSpots.length, w.crowns.length, w.streetLamps.length]).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect([w.roadGrid.size, w.buildingGrid.size, w.areaGrid.size, w.crownGrid.size, w.nodeRoads.size]).toEqual([0, 0, 0, 0, 0]);
    // and it can be loaded again
    w.addCell(first!, decodeCell(baked.cells.get(first!)!));
    expect(w.roads.length).toBeGreaterThan(0);
  });

  it('builds its road graph only when asked, of what it holds then', () => {
    const w = streamed(round(1));
    const nodes = w.nav.nodes.length;
    expect(nodes).toBeGreaterThan(50);
    expect(w.nav).toBe(w.nav);
    for (const k of round(2)) w.addCell(k, decodeCell(baked.cells.get(k)!));
    expect(w.nav.nodes.length).toBeGreaterThan(nodes);
  });
});

describe('the map as our server gives it (server/mapFiles.ts)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'poligona-map-'));
  beforeAll(() => {
    mkdirSync(join(dir, 'c'));
    writeFileSync(join(dir, 'index.json'), JSON.stringify(baked.index));
    for (const [key, rows] of baked.cells) writeFileSync(join(dir, 'c', `${key}.json`), JSON.stringify(rows));
  });

  const ask = async (files: MapFiles, url: string): Promise<{ handled: boolean; status: number; headers: Record<string, unknown>; body: string }> => {
    const out = { handled: false, status: 0, headers: {} as Record<string, unknown>, body: '' };
    const res = {
      writeHead(status: number, headers?: Record<string, unknown>) {
        out.status = status;
        out.headers = headers ?? {};
        return res;
      },
      end(body?: Buffer) {
        out.body = body ? body.toString('utf8') : '';
      },
    };
    out.handled = await files.handle({ url, method: 'GET' } as IncomingMessage, res as unknown as ServerResponse);
    return out;
  };

  it('reads the whole map from a folder: what the game server plays on, without the crowns and lamps only a view needs', () => {
    const map = readMap(dir, { noView: true })!;
    expect(map.index.id).toBe(baked.index.id);
    expect(map.data.roads.length).toBe(whole.roads.length);
    expect(map.data.parkingSpots.length).toBe(whole.parkingSpots.length);
    expect(map.data.crowns.length).toBe(0);
    expect(readMap(join(dir, 'nowhere'))).toBeNull();
  });

  it('gives the index always afresh and a cell under its id for good; nothing else', async () => {
    const files = new MapFiles(dir);
    const index = await ask(files, '/api/map/index.json');
    expect(index.status).toBe(200);
    expect(index.headers['Cache-Control']).toBe('no-cache');
    expect((JSON.parse(index.body) as { id: string }).id).toBe(baked.index.id);
    const key = baked.index.cells[0]!;
    const cell = await ask(files, `/api/map/c/${key}.json?v=${baked.index.id}`);
    expect(cell.status).toBe(200);
    expect(cell.headers['Cache-Control']).toMatch(/immutable/);
    expect(JSON.parse(cell.body)).toEqual(baked.cells.get(key));
    expect((await ask(files, `/api/map/c/${key}.json?v=old`)).headers['Cache-Control']).toBe('no-cache');
    expect((await ask(files, '/api/map/c/999_999.json')).status).toBe(404);
    expect((await ask(files, '/api/map/c/..%2F..%2Findex.json')).status).toBe(404);
    // a path that climbs out is no longer the map's: left to whoever answers next (nobody)
    expect((await ask(files, '/api/map/../../package.json')).handled).toBe(false);
    expect((await ask(files, '/api/places/x')).handled).toBe(false);
  });
});
