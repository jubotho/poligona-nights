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
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, Rng } from '../src/core/math';
import { MAP_CELLS } from '../src/data/map';
import { BOOTHS } from '../src/data/booths';
import type { QuestDef } from '../src/data/quests';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { MapFiles, readMap } from '../server/mapFiles';
import { bakeMap } from '../src/world/MapBake';
import type { BakedMap, BakeInput } from '../src/world/MapBake';
import { cellKey, clipToRect, decodeCell, decodeOverview, joinCells, thin } from '../src/world/MapData';
import { MapStream } from '../src/world/MapStream';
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
    // an area lies whole in its cells, under its id; a wide one (a forest, a quarter) is there in pieces,
    // one a cell, each an area of its own with the whole's kind and size, in the whole's place in the order
    const last = Math.max(...built.areas.map((a) => a.id));
    const size = baked.index.cell * M;
    const wide = (a: (typeof built.areas)[number]): boolean =>
      (Math.min(Math.floor(e.maxX / size), Math.floor(a.bbox.maxX / size)) - Math.max(Math.floor(e.minX / size), Math.floor(a.bbox.minX / size)) + 1) *
        (Math.min(Math.floor(e.maxY / size), Math.floor(a.bbox.maxY / size)) - Math.max(Math.floor(e.minY / size), Math.floor(a.bbox.minY / size)) + 1) >
      MAP_CELLS.wideArea;
    const held = new Set(whole.areas.map((a) => a.id));
    expect(whole.areas.filter((a) => a.id <= last).map((a) => a.id)).toEqual(built.areas.filter((a) => held.has(a.id)).map((a) => a.id));
    for (const a of built.areas) if (reaches(a)) expect(held.has(a.id), `area ${a.id}`).toBe(!wide(a));
    const pieces = whole.areas.filter((a) => a.id > last);
    expect(pieces.length).toBeGreaterThan(20);
    expect(new Set(pieces.map((a) => a.id)).size).toBe(pieces.length);
    const seam = MAP_CELLS.seam * M + 0.2;
    for (const p of pieces) {
      // a piece keeps to its one cell (and the seam round it)
      const cx = Math.floor((p.bbox.minX + p.bbox.maxX) / 2 / size),
        cy = Math.floor((p.bbox.minY + p.bbox.maxY) / 2 / size);
      expect(p.bbox.minX).toBeGreaterThanOrEqual(cx * size - seam);
      expect(p.bbox.maxX).toBeLessThanOrEqual((cx + 1) * size + seam);
      expect(p.bbox.minY).toBeGreaterThanOrEqual(cy * size - seam);
      expect(p.bbox.maxY).toBeLessThanOrEqual((cy + 1) * size + seam);
      expect(built.areas.some((a) => wide(a) && a.kind === p.kind && Math.abs(a.area - p.area) < 1 && a.rank === p.rank)).toBe(true);
    }
    // no cell holds an area more than a few cells wide any more
    for (const rows of baked.cells.values()) for (const a of rows.areas) expect(a[6].length, `area ${a[1]}`).toBeLessThan(700);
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
    const differ: { x: number; y: number }[] = [];
    for (const p of samples(1500)) {
      const inside = whole.isInsideBuilding(p.x, p.y);
      if (inside) walls++;
      // right on a wall's line a tenth of a px may tip it: only count clear disagreements
      if (inside !== built.isInsideBuilding(p.x, p.y)) expect(built.circleVsBuildings(p.x, p.y, 0.5, { nx: 0, ny: 0, depth: 0, building: null }) || whole.circleVsBuildings(p.x, p.y, 0.5, { nx: 0, ny: 0, depth: 0, building: null })).toBe(true);
      expect(Math.abs(whole.roadClearance(p.x, p.y) - built.roadClearance(p.x, p.y))).toBeLessThan(0.3);
      const a = whole.nearestRoad(p.x, p.y),
        b = built.nearestRoad(p.x, p.y);
      expect(a?.road.name).toBe(b?.road.name);
      // the ground under a point is the same, whole areas or cut into pieces
      if (whole.groundAt(p.x, p.y) !== built.groundAt(p.x, p.y)) differ.push(p);
    }
    expect(walls).toBeGreaterThan(50);
    // (only right on an area's outline may a tenth of a px tip it)
    expect(differ.length).toBeLessThanOrEqual(2);
    expect(new Set(samples(1500).map((p) => whole.groundAt(p.x, p.y))).size).toBeGreaterThan(4);
  });

  it('puts every place of the story where the built world puts it', () => {
    const specs = [...BOOTHS.map((b) => b.at), WORLD_CONFIG.playerStart, ...WORLD_CONFIG.pickups.map((p) => p.at)];
    for (const spec of specs) {
      const a = whole.resolveAnchor(spec),
        b = built.resolveAnchor(spec);
      expect(Math.hypot(a.x - b.x, a.y - b.y), JSON.stringify(spec)).toBeLessThan(0.5);
      expect(a.label).toBe(b.label);
    }
  });
});

describe('a polygon cut to a rectangle (how a wide area is cut into a piece a cell)', () => {
  const areaOf = (xy: number[]): number => {
    let a = 0;
    for (let i = 0; i < xy.length; i += 2) a += xy[i]! * xy[(i + 3) % xy.length]! - xy[(i + 2) % xy.length]! * xy[i + 1]!;
    return Math.abs(a) / 2;
  };
  it('keeps what is inside, and the pieces of a shape add up to the shape', () => {
    // an L of area 300 (a 20 × 20 square less a 10 × 10 corner)
    const L = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];
    expect(areaOf(L)).toBe(300);
    expect(areaOf(clipToRect(L, -5, -5, 25, 25))).toBe(300);
    expect(areaOf(clipToRect(L, 0, 0, 10, 10))).toBe(100);
    expect(clipToRect(L, 12, 12, 30, 30)).toEqual([]);
    expect(clipToRect(L, 40, 40, 50, 50)).toEqual([]);
    let sum = 0;
    for (let x = 0; x < 20; x += 8) for (let y = 0; y < 20; y += 8) sum += areaOf(clipToRect(L, x, y, x + 8, y + 8));
    expect(sum).toBeCloseTo(300, 6);
  });
});

describe('the whole map from far off (the overview a browser draws where it holds no cells)', () => {
  it('thins a line to within its tolerance and keeps its ends', () => {
    const line = Array.from({ length: 200 }, (_, i) => ({ x: i * 10, y: Math.sin(i / 9) * 40 + (i % 2) * 0.3 }));
    const thinned = thin(line, 2);
    expect(thinned.length).toBeLessThan(line.length / 3);
    expect(thinned[0]).toEqual(line[0]);
    expect(thinned[thinned.length - 1]).toEqual(line[line.length - 1]);
    // no point of the line is further from the thinned one than the tolerance
    for (const p of line) {
      let best = Infinity;
      for (let i = 0; i + 1 < thinned.length; i++) {
        const a = thinned[i]!,
          b = thinned[i + 1]!;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
        best = Math.min(best, Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y));
      }
      expect(best).toBeLessThanOrEqual(2 + 1e-9);
    }
    expect(thin([{ x: 0, y: 0 }, { x: 5, y: 5 }], 1)).toHaveLength(2);
  });

  it('holds the main streets and the big green of the whole map, under their own ids, in a fraction of the cells\' size', () => {
    const far = decodeOverview(baked.overview);
    const cfg = MAP_CELLS.overview;
    const main = built.roads.filter((r) => r.drivable && r.rank >= cfg.roadRank);
    expect(far.roads.map((r) => r.id)).toEqual(main.map((r) => r.id));
    expect(far.roads.some((r) => r.name.includes('Цариградско шосе'))).toBe(true);
    for (const r of far.roads) {
      const real = main.find((m) => m.id === r.id)!;
      expect(r.pts.length).toBeLessThanOrEqual(real.pts.length);
      // its ends are the street's ends (to the rounding)
      expect(Math.hypot(r.pts[0]!.x - real.pts[0]!.x, r.pts[0]!.y - real.pts[0]!.y)).toBeLessThan(1);
    }
    expect(far.areas.length).toBeGreaterThan(5);
    for (const a of far.areas) expect(built.areas.find((b) => b.id === a.id)!.area).toBeGreaterThanOrEqual(cfg.areaM2);
    let cells = 0;
    for (const rows of baked.cells.values()) cells += JSON.stringify(rows).length;
    expect(JSON.stringify(baked.overview).length).toBeLessThan(cells / 20);
  });

  it('is drawn only where a streamed map holds no cell of a street', () => {
    const far = decodeOverview(baked.overview);
    const w = WorldMap.streamed(baked.index);
    w.overview = far;
    const road = far.roads.find((r) => r.name.includes('Цариградско шосе'))!;
    expect(w.holds(road.id)).toBe(false);
    const key = baked.index.cells.find((k) => baked.cells.get(k)!.roads.some((row) => row[0] === road.id))!;
    w.addCell(key, decodeCell(baked.cells.get(key)!));
    expect(w.holds(road.id)).toBe(true);
    w.removeCell(key);
    expect(w.holds(road.id)).toBe(false);
    // a map that is all there holds everything
    expect(whole.holds(road.id)).toBe(true);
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

describe('the map following a player (world/MapStream.ts)', () => {
  const cfg = { hold: 500, release: 800, parallel: 4, perFrame: 2 };
  /** A stream whose cells come when `deliver` is called: as a line to the server would bring them. */
  const stream = (fail = new Set<string>()): { w: WorldMap; s: MapStream; asked: string[]; deliver: () => Promise<void> } => {
    const w = WorldMap.streamed(baked.index);
    const asked: string[] = [];
    const waiting: (() => void)[] = [];
    const s = new MapStream(
      w,
      baked.index,
      (key) =>
        new Promise((done) => {
          asked.push(key);
          waiting.push(() => done(fail.has(key) ? null : baked.cells.get(key)!));
        }),
      cfg,
    );
    const deliver = async (): Promise<void> => {
      for (const go of waiting.splice(0)) go();
      await new Promise((r) => setTimeout(r, 0));
    };
    return { w, s, asked, deliver };
  };
  /** Updates and deliveries until nothing more is on its way. */
  const settle = async (t: ReturnType<typeof stream>, x: number, y: number): Promise<void> => {
    for (let i = 0; i < 200; i++) {
      t.s.update(x, y);
      await t.deliver();
      if (t.s.pending === 0 && t.s.ready(x, y)) return;
    }
    throw new Error('the stream never settled');
  };

  it('loads the cells round the player, nearest first, a few at a time', async () => {
    const t = stream();
    const [x, y] = baked.index.start;
    t.s.update(x, y);
    // no more than `parallel` asked at once, and the first is the cell the player stands in
    expect(t.asked.length).toBe(cfg.parallel);
    const size = baked.index.cell * M;
    expect(t.asked[0]).toBe(cellKey(Math.floor(x / size), Math.floor(y / size)));
    await t.deliver();
    const before = t.w.rev;
    t.s.update(x, y);
    expect(t.w.rev - before).toBe(cfg.perFrame);
    await settle(t, x, y);
    expect(t.s.ready(x, y)).toBe(true);
    // everything within reach, and no cell asked for twice
    expect(new Set(t.asked).size).toBe(t.asked.length);
    expect(t.w.isInsideBuilding(x, y)).toBe(whole.isInsideBuilding(x, y));
    expect(t.w.roadClearance(x + 300 * M, y)).toBeCloseTo(whole.roadClearance(x + 300 * M, y), 6);
    expect([...t.w.cellKeys].length).toBeLessThan(baked.cells.size / 2);
  });

  it('lets go of what is left behind, and never more than a player in one place needs', async () => {
    const t = stream();
    const [x, y] = baked.index.start;
    await settle(t, x, y);
    const held = [...t.w.cellKeys].length;
    // a drive of two kilometres east, a few metres a frame
    let most = held;
    for (let d = 0; d <= 2000; d += 5) {
      t.s.update(x + d * M, y);
      if (d % 50 === 0) await t.deliver();
      most = Math.max(most, [...t.w.cellKeys].length);
    }
    await settle(t, x + 2000 * M, y);
    const there = [...t.w.cellKeys];
    expect(most).toBeLessThan(held * 2.2);
    // nothing within reach is missing, nothing past the release distance is kept
    const size = baked.index.cell * M;
    for (const key of there) {
      const [cx, cy] = key.split('_').map(Number) as [number, number];
      const dx = Math.max(cx * size - (x + 2000 * M), 0, x + 2000 * M - (cx + 1) * size),
        dy = Math.max(cy * size - y, 0, y - (cy + 1) * size);
      expect(Math.hypot(dx, dy) / M, key).toBeLessThanOrEqual(cfg.release);
    }
    expect(t.w.hasCell(cellKey(Math.floor(x / size), Math.floor(y / size)))).toBe(false);
  });

  it('takes in a cell that comes after the player turned away from it, so nothing asked for waits for ever', async () => {
    const t = stream();
    const [x, y] = baked.index.start;
    await settle(t, x, y);
    // a step east brings more cells into reach: they are asked for ...
    const asked = t.asked.length;
    t.s.update(x + (cfg.release - cfg.hold - 50) * M, y);
    const late = t.asked.slice(asked);
    expect(late.length).toBeGreaterThan(0);
    // ... and come only once the player is back where they were, out of reach of them but within what is kept
    t.s.update(x, y);
    await t.deliver();
    expect(t.s.pending).toBe(late.length);
    for (let i = 0; i < 10; i++) t.s.update(x, y);
    expect(t.s.pending).toBe(0);
    for (const key of late) expect(t.w.hasCell(key), key).toBe(true);
  });

  it('asks again later for a cell that could not be had, and plays on meanwhile', async () => {
    const [x, y] = baked.index.start;
    const size = baked.index.cell * M;
    const here = cellKey(Math.floor(x / size), Math.floor(y / size));
    const fail = new Set([here]);
    const t = stream(fail);
    for (let i = 0; i < 40; i++) {
      t.s.update(x, y);
      await t.deliver();
    }
    expect(t.w.hasCell(here)).toBe(false);
    expect(t.s.ready(x, y)).toBe(false);
    // the cell under the player is missing: what is measured against the buildings waits
    expect(t.w.settling).toBe(true);
    expect(t.asked.filter((k) => k === here).length).toBe(1);
    expect([...t.w.cellKeys].length).toBeGreaterThan(3);
    // the line is back
    fail.clear();
    for (let i = 0; i < 300 && !t.w.hasCell(here); i++) {
      t.s.update(x, y);
      await t.deliver();
    }
    expect(t.w.hasCell(here)).toBe(true);
    expect(t.asked.filter((k) => k === here).length).toBe(2);
    t.s.update(x, y);
    expect(t.w.settling).toBe(false);
  });
});

describe('a browser in the shared world, holding only the map round its player', () => {
  it('draws the server\'s world and drives in it: the phones and rooms are told, no road graph is ever built', () => {
    // the server: the whole map
    const g = new Game(whole, new AudioSynth(), 9);
    g.shared = true;
    g.resetWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
    const told = { booths: g.booths, story: g.story.map((q) => q.id), rooms: g.rooms.told(), sights: g.sights.tell() };

    // the browser: the cells round the start, and what the server's welcome told (as it comes over the line)
    const w = WorldMap.streamed(baked.index);
    const size = baked.index.cell * M;
    const [sx, sy] = baked.index.start;
    for (let cx = Math.floor(sx / size) - 2; cx <= Math.floor(sx / size) + 2; cx++) {
      for (let cy = Math.floor(sy / size) - 2; cy <= Math.floor(sy / size) + 2; cy++) {
        const rows = baked.cells.get(cellKey(cx, cy));
        if (rows) w.addCell(cellKey(cx, cy), decodeCell(rows));
      }
    }
    const c = new Game(w, new AudioSynth(), 1, JSON.parse(JSON.stringify(told)) as typeof told);
    c.shared = true;
    expect(c.booths.map((p) => [p.id, p.name, p.x, p.y])).toEqual(g.booths.map((p) => [p.id, p.name, p.x, p.y]));
    expect(c.booths.length).toBeGreaterThan(0);
    expect(c.story).toEqual(g.story);
    expect(c.rooms.list.map((r) => [r.def.id, r.x, r.y, r.solids.length])).toEqual(g.rooms.list.map((r) => [r.def.id, r.x, r.y, r.solids.length]));
    expect(c.rooms.list[0]!.def).toBe(g.rooms.list[0]!.def);
    expect(c.vehicles.length + c.npcs.length + c.pickups.length).toBe(0);

    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    const deliver = (): void => {
      const snap = seat.snapshot(g, { cues: [], booms: [], pops: [] });
      if (snap) for (const h of handlers) h(snap);
    };
    deliver();
    expect(client.ready).toBe(true);
    input.hold('up');
    for (let i = 0; i < 4 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      seat.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      if (i % 2 === 1) deliver();
    }
    const mine = me.player.vehicle!,
      theirs = seat.slot!.player.vehicle!;
    expect(Math.hypot(theirs.x - sx, theirs.y - sy)).toBeGreaterThan(10 * M);
    expect(Math.hypot(mine.x - theirs.x, mine.y - theirs.y)).toBeLessThan(2 * M);
    expect(c.vehicles.length).toBeGreaterThan(5);
    // nothing on the page asked for a route or a pavement: the graphs were never built
    expect((w as unknown as { navs: unknown }).navs).toBeNull();

    // a job to a place far outside the cells this browser holds: its marker and the place's name are
    // the server's (the browser cannot find a place by name on the part of the map it has)
    const far = whole.landmarks.find((l) => !l.indoor && l.name.length > 3 && Math.hypot(l.x - theirs.x, l.y - theirs.y) > 1600 * M && whole.landmarks.filter((o) => o.name === l.name).length === 1)!;
    expect(w.findLandmark(far.name)).toBeNull();
    const job: QuestDef = {
      id: 'far_job', title: 'Далече', tagline: '', giver: 'andy', reward: 1, completeText: '', failText: '',
      steps: [{ type: 'GO_TO_LOCATION', text: 'Иди до {place}', at: { kind: 'landmark', name: far.name, snap: 'road', fallback: { kind: 'rel', u: 0.5, v: 0.5 } }, radius: 9 }],
    };
    seat.slot!.quests.offer(job);
    expect(seat.slot!.quests.start(job.id)).toBe(true);
    deliver();
    const there = seat.slot!.quests.marker()!;
    expect(Math.hypot(there.x - far.x, there.y - far.y)).toBeLessThan(120 * M);
    expect(me.quests.active?.def.id).toBe('far_job');
    const shown = me.quests.marker()!;
    expect(Math.hypot(shown.x - there.x, shown.y - there.y)).toBeLessThan(0.2);
    expect(shown.radius).toBeCloseTo(there.radius, 0);
    expect(me.quests.objectiveText()).toBe(seat.slot!.quests.objectiveText());
    expect(me.quests.objectiveText()).toContain(far.name);
  });
});

describe('the map as our server gives it (server/mapFiles.ts)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'poligona-map-'));
  beforeAll(() => {
    mkdirSync(join(dir, 'c'));
    writeFileSync(join(dir, 'index.json'), JSON.stringify(baked.index));
    writeFileSync(join(dir, 'overview.json'), JSON.stringify(baked.overview));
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
    // under another bake's id: refused, never a cell of this bake in that one's place
    const old = await ask(files, `/api/map/c/${key}.json?v=old`);
    expect(old.status).toBe(409);
    expect(old.body).toBe('');
    expect((await ask(files, '/api/map/overview.json?v=old')).status).toBe(409);
    expect((await ask(files, `/api/map/c/${key}.json`)).headers['Cache-Control']).toBe('no-cache');
    const far = await ask(files, `/api/map/overview.json?v=${baked.index.id}`);
    expect(far.headers['Cache-Control']).toMatch(/immutable/);
    expect(JSON.parse(far.body)).toEqual(baked.overview);
    expect((await ask(files, '/api/map/c/999_999.json')).status).toBe(404);
    expect((await ask(files, '/api/map/c/..%2F..%2Findex.json')).status).toBe(404);
    // a path that climbs out is no longer the map's: left to whoever answers next (nobody)
    expect((await ask(files, '/api/map/../../package.json')).handled).toBe(false);
    expect((await ask(files, '/api/places/x')).handled).toBe(false);
  });
});
