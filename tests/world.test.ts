import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { M } from '../src/core/math';
import MAP_AREA from '../src/data/mapArea.json';
import { ROAD_WIDTHS } from '../src/data/roadWidths';
import { HOME_AREA, MAP_BBOX, MAP_CENTER, PX_PER_METER, project, projectBBox, unproject } from '../src/world/GeoProjection';
import { ImageryGrid, tileLat, tileLon } from '../src/world/Imagery';
import type { ImageryManifest } from '../src/world/Imagery';
import { NavGraph, laneOffset } from '../src/world/NavGraph';
import type { NavRoad } from '../src/world/NavGraph';
import { clipPolyline } from '../src/world/osmGeometry';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { generateProceduralOsm } from '../src/world/ProceduralMap';
import { SpatialHashGrid } from '../src/world/SpatialHashGrid';
import { WorldMap } from '../src/world/WorldMap';

describe('GeoProjection', () => {
  it('maps the map centre to the world origin', () => {
    const p = project(MAP_CENTER.lat, MAP_CENTER.lon);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(0, 6);
  });

  it('uses 14 px per metre with north up', () => {
    expect(PX_PER_METER).toBe(14);
    // a thousandth of a degree on the ellipsoid at Sofia: 111.09 m north, 82.0 m east
    const north = project(MAP_CENTER.lat + 0.001, MAP_CENTER.lon);
    expect(north.y).toBeLessThan(0);
    expect(-north.y / PX_PER_METER).toBeCloseTo(111.09, 1);
    const east = project(MAP_CENTER.lat, MAP_CENTER.lon + 0.001);
    expect(east.x).toBeGreaterThan(0);
    expect(east.x / PX_PER_METER).toBeCloseTo(82.0, 1);
  });

  it("is the plane Google's 3D tiles are placed on, across the whole of Sofia", () => {
    // the frame the tiles library puts at the map centre (east, north, up), as GoogleTiles3D asks for it
    const DEG = Math.PI / 180;
    const frame = WGS84_ELLIPSOID.getEastNorthUpFrame(MAP_CENTER.lat * DEG, MAP_CENTER.lon * DEG, MAP_AREA.groundHeight, new Matrix4()).invert();
    const v = new Vector3();
    let worst = 0;
    for (let dLat = -0.12; dLat <= 0.121; dLat += 0.03) {
      for (let dLon = -0.2; dLon <= 0.201; dLon += 0.05) {
        const lat = MAP_CENTER.lat + dLat,
          lon = MAP_CENTER.lon + dLon;
        WGS84_ELLIPSOID.getCartographicToPosition(lat * DEG, lon * DEG, MAP_AREA.groundHeight, v).applyMatrix4(frame);
        const p = project(lat, lon);
        worst = Math.max(worst, Math.hypot(p.x / PX_PER_METER - v.x, -p.y / PX_PER_METER - v.y));
      }
    }
    // 13 km north and 16 km east of the centre, to the centimetre
    expect(worst).toBeLessThan(0.01);
  });

  it('round-trips far from the centre too', () => {
    for (const [lat, lon] of [[42.78, 23.2], [42.56, 23.55], [42.7, 23.32]] as const) {
      const q = unproject(project(lat, lon).x, project(lat, lon).y);
      expect(q.lat).toBeCloseTo(lat, 9);
      expect(q.lon).toBeCloseTo(lon, 9);
    }
  });

  it('round-trips through unproject', () => {
    for (const [lat, lon] of [[42.6595, 23.376], [42.6685, 23.3905], [42.6631, 23.3899]] as const) {
      const p = project(lat, lon);
      const q = unproject(p.x, p.y);
      expect(q.lat).toBeCloseTo(lat, 9);
      expect(q.lon).toBeCloseTo(lon, 9);
    }
  });

  it('projects the home district (Poligona) to roughly 1.19 km × 1.0 km, inside the played area', () => {
    const b = HOME_AREA;
    expect((b.maxX - b.minX) / M).toBeGreaterThan(1150);
    expect((b.maxX - b.minX) / M).toBeLessThan(1230);
    expect((b.maxY - b.minY) / M).toBeGreaterThan(980);
    expect((b.maxY - b.minY) / M).toBeLessThan(1020);
    const all = projectBBox(MAP_BBOX);
    expect(all.minX).toBeLessThanOrEqual(b.minX);
    expect(all.minY).toBeLessThanOrEqual(b.minY);
    expect(all.maxX).toBeGreaterThanOrEqual(b.maxX);
    expect(all.maxY).toBeGreaterThanOrEqual(b.maxY);
  });
});

describe('SpatialHashGrid', () => {
  it('finds items by overlapping cells, each once', () => {
    const g = new SpatialHashGrid<string>(100);
    g.insert('a', 10, 10, 20, 20);
    g.insert('wide', -150, -150, 350, 350); // spans many cells
    g.insert('far', 5000, 5000, 5010, 5010);
    const hits = g.query(0, 0, 120, 120);
    expect(hits.sort()).toEqual(['a', 'wide']);
    expect(g.query(4990, 4990, 5020, 5020)).toEqual(['far']);
    expect(g.query(-9000, -9000, -8000, -8000)).toEqual([]);
  });

  it('handles negative coordinates, removal and updates', () => {
    const g = new SpatialHashGrid<{ id: number }>(64);
    const a = { id: 1 },
      b = { id: 2 };
    g.insert(a, -500, -500, -480, -480);
    g.insert(b, -40, -40, 40, 40);
    expect(g.queryRadius(-490, -490, 30)).toEqual([a]);
    expect(g.size).toBe(2);
    g.update(a, 1000, 1000, 1010, 1010);
    expect(g.queryRadius(-490, -490, 30)).toEqual([]);
    expect(g.queryRadius(1005, 1005, 10)).toEqual([a]);
    expect(g.remove(b)).toBe(true);
    expect(g.remove(b)).toBe(false);
    expect(g.query(-100, -100, 100, 100)).toEqual([]);
    g.clear();
    expect(g.size).toBe(0);
  });

  it('emptied and filled again every step, finds exactly what was put in since: as a grid made anew would', () => {
    // the grids of what moves are rebuilt every step; `clear` keeps the cells for the next fill (no garbage),
    // so nothing of an earlier fill may be found, and what is found must come in the same order
    const kept = new SpatialHashGrid<{ id: number }>(50);
    const items = Array.from({ length: 40 }, (_, id) => ({ id }));
    let seed = 7;
    const rand = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let step = 0; step < 1500; step++) {
      const fresh = new SpatialHashGrid<{ id: number }>(50);
      kept.clear();
      expect(kept.size).toBe(0);
      // some are gone this step, the rest have moved; now and then all stand somewhere else entirely
      const base = step % 400 < 200 ? 0 : 5000;
      for (const it of items) {
        if ((it.id + step) % 7 === 0) continue;
        const x = base + rand() * 600 - 300,
          y = base + rand() * 600 - 300,
          r = 5 + rand() * 60;
        for (const g of [kept, fresh]) g.insert(it, x - r, y - r, x + r, y + r);
      }
      expect(kept.size).toBe(fresh.size);
      for (let q = 0; q < 4; q++) {
        const x = base + rand() * 700 - 350,
          y = base + rand() * 700 - 350,
          r = rand() * 200;
        expect(kept.queryRadius(x, y, r).map((i) => i.id)).toEqual(fresh.queryRadius(x, y, r).map((i) => i.id));
      }
      // taken out or moved within the step, as a grid made anew does it
      const one = items[step % items.length]!;
      expect(kept.remove(one)).toBe(fresh.remove(one));
      for (const g of [kept, fresh]) g.update(items[(step + 3) % items.length]!, base, base, base + 10, base + 10);
      expect(kept.size).toBe(fresh.size);
      expect(kept.queryRadius(base, base, 120).map((i) => i.id)).toEqual(fresh.queryRadius(base, base, 120).map((i) => i.id));
    }
    // and it does not keep what is long gone: the cells of the place everyone left, the items never put in again
    const inside = kept as unknown as { cells: Map<number, unknown>; held: Map<unknown, unknown> };
    const gone = { id: -1 };
    kept.insert(gone, 90000, 90000, 90010, 90010);
    const cells = inside.cells.size;
    for (let step = 0; step < 1300; step++) {
      kept.clear();
      kept.insert(items[0]!, 0, 0, 10, 10);
    }
    expect(inside.cells.size).toBeLessThan(cells);
    expect(inside.cells.size).toBeLessThanOrEqual(4);
    expect(inside.held.has(gone)).toBe(false);
    expect(kept.queryRadius(90005, 90005, 50)).toEqual([]);
  });

  it('rejects a non-positive cell size', () => {
    expect(() => new SpatialHashGrid(0)).toThrow();
  });
});

function road(id: number, ids: number[], coords: [number, number][], extra: Partial<NavRoad> = {}): NavRoad {
  return {
    id, name: `r${id}`, nodeIds: ids, pts: coords.map(([x, y]) => ({ x, y })), oneway: false, lanes: 2,
    laneWidth: 40, width: 90, speed: 100, traffic: true, cls: 'residential', level: 0, ...extra,
  };
}

describe('NavGraph', () => {
  // 1 ─ 2 ─ 3
  //     │   │      (3→6 is one-way, 4 is a dead end)
  // 4 ─ 5 ─ 6
  const roads = [
    road(1, [1, 2, 3], [[0, 0], [100, 0], [200, 0]]),
    road(2, [2, 5], [[100, 0], [100, 100]]),
    road(3, [3, 6], [[200, 0], [200, 100]], { oneway: true, lanes: 2 }),
    road(4, [4, 5, 6], [[0, 100], [100, 100], [200, 100]]),
    road(9, [50, 51], [[900, 900], [990, 900]]), // disconnected island
  ];

  it('builds nodes and directed edges from road node ids', () => {
    const g = NavGraph.fromRoads(roads);
    expect(g.nodes.length).toBe(8);
    // 5 two-way segments (10 edges) + 1 one-way + island (2)
    expect(g.edges.length).toBe(13);
    expect(g.getNode(3)!.edges.map((e) => e.to.id).sort()).toEqual([2, 6]);
    expect(g.getNode(6)!.edges.map((e) => e.to.id)).toEqual([5]);
  });

  it('finds the shortest path with A*', () => {
    const g = NavGraph.fromRoads(roads);
    const path = g.findPath(g.getNode(1)!, g.getNode(6)!)!;
    expect(path.map((n) => n.id)).toEqual([1, 2, 3, 6]);
    expect(g.findPath(g.getNode(4)!, g.getNode(4)!)!.map((n) => n.id)).toEqual([4]);
  });

  it('respects one-way streets', () => {
    const g = NavGraph.fromRoads(roads);
    // 6 → 3 must go around because 3→6 is one-way
    expect(g.findPath(g.getNode(6)!, g.getNode(3)!)!.map((n) => n.id)).toEqual([6, 5, 2, 3]);
  });

  it('searches one after another on the same graph without one disturbing the next', () => {
    // a search keeps its working arrays for the next one (a city's graph is too big to clear each time)
    const g = NavGraph.fromRoads(roads);
    const ids = (a: number, b: number): number[] | null => g.findPath(g.getNode(a)!, g.getNode(b)!)?.map((n) => n.id) ?? null;
    const first = ids(1, 6);
    expect(ids(6, 3)).toEqual([6, 5, 2, 3]);
    expect(ids(1, 50)).toBeNull();
    expect(ids(50, 51)).toEqual([50, 51]);
    expect(ids(1, 6)).toEqual(first);
    // a search cut short (too few junctions allowed) finds nothing, and leaves nothing behind
    expect(g.findPath(g.getNode(1)!, g.getNode(6)!, 1)).toBeNull();
    expect(ids(1, 6)).toEqual(first);
  });

  it('carries a search on a few junctions at a time, several at once, each finding what one go finds', () => {
    // a route across a city is looked for a little each step (systems/Routes.ts): it must not hold the world still
    const g = NavGraph.fromRoads(roads);
    const whole = g.findPath(g.getNode(6)!, g.getNode(3)!)!.map((n) => n.id);
    const a = g.search(g.getNode(6)!, g.getNode(3)!);
    const b = g.search(g.getNode(1)!, g.getNode(6)!);
    const none = g.search(g.getNode(1)!, g.getNode(50)!);
    expect(a.done).toBe(false);
    expect(a.path).toBeNull();
    let steps = 0;
    while (!(a.done && b.done && none.done) && steps++ < 100) {
      a.step(1);
      // another search made in the middle of these does not disturb them
      if (steps === 2) expect(g.findPath(g.getNode(1)!, g.getNode(6)!)!.map((n) => n.id)).toEqual([1, 2, 3, 6]);
      b.step(1);
      none.step(1);
    }
    expect(steps).toBeGreaterThan(2);
    expect(a.path!.map((n) => n.id)).toEqual(whole);
    expect(b.path!.map((n) => n.id)).toEqual([1, 2, 3, 6]);
    expect(none.path).toBeNull();
    // given up: over, with no way, and its working arrays serve the next search
    const c = g.search(g.getNode(6)!, g.getNode(3)!);
    c.step(1);
    c.cancel();
    expect(c.done).toBe(true);
    expect(c.path).toBeNull();
    expect(g.findPath(g.getNode(6)!, g.getNode(3)!)!.map((n) => n.id)).toEqual(whole);
    // leaning harder towards the goal still finds a way
    expect(g.findPath(g.getNode(1)!, g.getNode(6)!, 80000, 2)).not.toBeNull();
  });

  it('returns null between disconnected components and labels the main one', () => {
    const g = NavGraph.fromRoads(roads);
    expect(g.findPath(g.getNode(1)!, g.getNode(50)!)).toBeNull();
    expect(g.getNode(1)!.comp).toBe(g.mainComp);
    expect(g.getNode(50)!.comp).not.toBe(g.mainComp);
  });

  it('keeps ambient traffic out of dead ends and islands', () => {
    const g = NavGraph.fromRoads(roads);
    const into4 = g.getNode(5)!.edges.find((e) => e.to.id === 4)!;
    const into1 = g.getNode(2)!.edges.find((e) => e.to.id === 1)!;
    expect(into4.traffic).toBe(false);
    expect(into1.traffic).toBe(false);
    expect(g.getNode(2)!.edges.find((e) => e.to.id === 3)!.traffic).toBe(true);
    expect(g.getNode(50)!.edges[0]!.traffic).toBe(false);
  });

  it('snaps to the nearest edge and node', () => {
    const g = NavGraph.fromRoads(roads);
    const hit = g.nearestEdge(150, 12)!;
    expect(hit.dist).toBeCloseTo(12, 5);
    expect(hit.x).toBeCloseTo(150, 5);
    expect([hit.edge.from.id, hit.edge.to.id].sort()).toEqual([2, 3]);
    expect(g.nearestNode(190, 90)!.id).toBe(6);
    expect(g.nearestEdge(5000, 5000, 100)).toBeNull();
  });

  it('never picks a U-turn while another exit exists', () => {
    const g = NavGraph.fromRoads(roads);
    const e12 = g.getNode(1)!.edges[0]!;
    for (let i = 0; i < 20; i++) expect(g.nextEdge(e12, i / 20)!.to.id).not.toBe(1);
    const e21 = g.getNode(2)!.edges.find((e) => e.to.id === 1)!;
    expect(g.nextEdge(e21, 0.5)!.to.id).toBe(2); // dead end: turn back
  });

  it('offsets lanes to the right of travel', () => {
    const g = NavGraph.fromRoads(roads);
    const twoWay = g.getNode(1)!.edges[0]!;
    expect(laneOffset(twoWay, 0)).toBeCloseTo(20, 5); // half a lane right of the centre line
    const oneWay = g.getNode(3)!.edges.find((e) => e.to.id === 6)!;
    expect(laneOffset(oneWay, 0)).toBeCloseTo(20, 5);
    expect(laneOffset(oneWay, 1)).toBeCloseTo(-20, 5);
  });

  it('marks the mutually reachable core and excludes one-way stubs', () => {
    // 1 ⇄ 2 ⇄ 3, plus a one-way feeder 7 → 1 and a one-way exit 3 → 8
    const g = NavGraph.fromRoads([
      road(1, [1, 2, 3], [[0, 0], [100, 0], [200, 0]]),
      road(2, [7, 1], [[-100, 0], [0, 0]], { oneway: true }),
      road(3, [3, 8], [[200, 0], [300, 0]], { oneway: true }),
    ]);
    expect([1, 2, 3].every((id) => g.getNode(id)!.core)).toBe(true);
    expect(g.getNode(7)!.core).toBe(false); // can leave it, never return
    expect(g.getNode(8)!.core).toBe(false); // can reach it, never leave
    expect(g.nearestCore(-90, 5)!.id).toBe(1);
    expect(g.nearestNode(-90, 5)!.id).toBe(7);
  });

  it('removes blocked edges', () => {
    const g = NavGraph.fromRoads(roads);
    const removed = g.removeEdges((e) => e.road.id === 2);
    expect(removed).toBe(2);
    expect(g.findPath(g.getNode(1)!, g.getNode(5)!)!.map((n) => n.id)).toEqual([1, 2, 3, 6, 5]);
  });
});

describe('OsmParser + WorldMap', () => {
  it('clips polylines at the map border', () => {
    const pieces = clipPolyline(
      [{ x: -50, y: 5 }, { x: 5, y: 5 }, { x: 50, y: 5 }, { x: 200, y: 5 }],
      [1, 2, 3, 4],
      { minX: 0, minY: 0, maxX: 100, maxY: 10 },
    );
    expect(pieces.length).toBe(1);
    expect(pieces[0]!.pts.map((p) => p.x)).toEqual([0, 5, 50, 100]);
    expect(pieces[0]!.ids.slice(1, 3)).toEqual([2, 3]);
  });

  it('parses the baked Poligona map into a connected, usable world', () => {
    const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
    const data = JSON.parse(readFileSync(file, 'utf8')) as OsmData;
    const parsed = parseOsm(data);
    expect(parsed.buildings.length).toBeGreaterThan(50);
    expect(parsed.roads.filter((r) => r.drivable).length).toBeGreaterThan(50);
    const world = new WorldMap(parsed, 'baked');
    const main = world.nav.nodes.filter((n) => n.comp === world.nav.mainComp).length;
    expect(main / world.nav.nodes.length).toBeGreaterThan(0.7);
    expect(world.nav.edges.filter((e) => e.traffic).length).toBeGreaterThan(100);
    // real landmarks and streets resolve to on-map, out-of-wall positions
    for (const spec of [
      { kind: 'landmark', name: 'Shell' } as const,
      { kind: 'road', name: 'Цариградско шосе', t: 0.5 } as const,
      { kind: 'road', name: 'Иван Абаджиев', snap: 'curb' } as const,
      { kind: 'rel', u: 0.5, v: 0.5, snap: 'yard' } as const,
    ]) {
      const a = world.resolveAnchor(spec);
      expect(world.inBounds(a.x, a.y)).toBe(true);
      expect(world.isInsideBuilding(a.x, a.y)).toBe(false);
    }
    expect(world.findLandmark('McDonald')).not.toBeNull();
    console.log(world.stats);
  });

  it('falls back to a procedural district that still parses', () => {
    const world = new WorldMap(parseOsm(generateProceduralOsm()), 'procedural');
    expect(world.buildings.length).toBeGreaterThan(50);
    expect(world.nav.nodes.length).toBeGreaterThan(50);
    const a = world.resolveAnchor({ kind: 'landmark', name: 'does-not-exist', fallback: { kind: 'rel', u: 0.5, v: 0.5 } });
    expect(world.inBounds(a.x, a.y)).toBe(true);
  });

  it('lines the drivable streets with lamps: on the kerb, off every road, out of buildings, never two together', () => {
    const world = new WorldMap(parseOsm(generateProceduralOsm()), 'procedural');
    const lamps = world.streetLamps;
    expect(lamps.length).toBeGreaterThan(50);
    expect(world.streetLamps).toBe(lamps);
    const grid = new SpatialHashGrid<{ x: number; y: number }>(30 * M);
    for (const l of lamps) {
      expect(world.isInsideBuilding(l.x, l.y)).toBe(false);
      expect(world.roadClearance(l.x, l.y, 30 * M, (r) => r.drivable)).toBeGreaterThanOrEqual(0.5 * M);
      expect(grid.queryRadius(l.x, l.y, 10 * M).some((o) => Math.hypot(o.x - l.x, o.y - l.y) < 10 * M)).toBe(false);
      grid.insert(l, l.x, l.y, l.x, l.y);
    }
  });
});

describe('Real-world extras (imagery, labels, blocks)', () => {
  const bakedMap = (): OsmData =>
    JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
  // the tile ranges `npm run fetch-imagery` bakes for zoom 17 and 19
  const manifest: ImageryManifest = {
    version: 1, source: 'test', attribution: 'test imagery', tileSize: 256,
    levels: { '17': { x0: 74041, x1: 74057, y0: 48321, y1: 48336 }, '19': { x0: 296165, x1: 296230, y0: 193285, y1: 193347 } },
    offset: [0, 0], lean: [-0.05, -0.29],
  };

  it('places imagery tiles where the map projection puts their corners', () => {
    const grid = new ImageryGrid(manifest);
    expect(grid.levels.map((l) => l.z)).toEqual([17, 19]);
    const l19 = grid.finest;
    // a zoom-19 texel is ~0.22 m at this latitude
    expect(l19.texel / M).toBeGreaterThan(0.2);
    expect(l19.texel / M).toBeLessThan(0.24);
    // a tile lies where the projection puts its corners (to a couple of centimetres: the
    // flat map bends it a hair), and shares its edge with the next one in the row
    const nw = project(tileLat(l19.range.y0, 19), tileLon(l19.range.x0, 19));
    const first = grid.rect(l19, 0, 0, { minX: 0, minY: 0, maxX: 0, maxY: 0 });
    expect(Math.abs(first.minX - nw.x) / M).toBeLessThan(0.03);
    expect(Math.abs(first.minY - nw.y) / M).toBeLessThan(0.03);
    expect(grid.rect(l19, 1, 0, { minX: 0, minY: 0, maxX: 0, maxY: 0 }).minX).toBeCloseTo(first.maxX, 6);
    // the rows and columns through the centre are only where to look for a tile: off by under a metre here
    expect(Math.abs(l19.colX[0]! - nw.x) / M).toBeLessThan(1);
    expect(Math.abs(l19.rowY[0]! - nw.y) / M).toBeLessThan(1);
    // edges only ever grow east and south
    for (let i = 1; i <= l19.cols; i++) expect(l19.colX[i]!).toBeGreaterThan(l19.colX[i - 1]!);
    for (let j = 1; j <= l19.rows; j++) expect(l19.rowY[j]!).toBeGreaterThan(l19.rowY[j - 1]!);
    // the imagery covers the whole playable rectangle
    const play = projectBBox(MAP_BBOX);
    const b = grid.bounds;
    expect(b.minX).toBeLessThan(play.minX);
    expect(b.maxX).toBeGreaterThan(play.maxX);
    expect(b.minY).toBeLessThan(play.minY);
    expect(b.maxY).toBeGreaterThan(play.maxY);
    expect(grid.leanY / M).toBeCloseTo(-0.29, 6);
  });

  it('picks a coarser level when zoomed out and finds the tiles under a view', () => {
    const grid = new ImageryGrid(manifest);
    expect(grid.pickLevel(0.05).z).toBe(17);
    expect(grid.pickLevel(2).z).toBe(19);
    const l = grid.finest;
    const view = { minX: -50 * M, minY: -40 * M, maxX: 50 * M, maxY: 40 * M };
    const cov = grid.cover(l, view)!;
    expect(cov).not.toBeNull();
    expect(l.colX[cov.c0]!).toBeLessThanOrEqual(view.minX);
    expect(l.colX[cov.c1 + 1]!).toBeGreaterThanOrEqual(view.maxX);
    expect(l.rowY[cov.r0]!).toBeLessThanOrEqual(view.minY);
    expect(l.rowY[cov.r1 + 1]!).toBeGreaterThanOrEqual(view.maxY);
    expect(grid.cover(l, { minX: 1e7, minY: 1e7, maxX: 1e7 + 10, maxY: 1e7 + 10 })).toBeNull();
  });

  it('knows apartment blocks by their number', () => {
    const parsed = parseOsm(bakedMap());
    const world = new WorldMap(parsed, 'baked');
    const block = world.findLandmark('бл. 55');
    expect(block).not.toBeNull();
    expect(block!.indoor).toBe(false);
    expect(parsed.buildings.filter((b) => b.houseNumber !== '').length).toBeGreaterThan(40);
  });

  it('gives the streets measured on the photos their real width (ROAD_WIDTHS), and keeps every lamp off the road', () => {
    const world = new WorldMap(parseOsm(bakedMap()), 'baked');
    for (const fix of ROAD_WIDTHS) {
      const pieces = world.roads.filter((r) => r.name === fix.street && r.lanes === fix.lanes && r.oneway === fix.oneway);
      expect(pieces.length, fix.street).toBeGreaterThan(0);
      for (const r of pieces) expect(r.width / M).toBeCloseTo(fix.width, 5);
    }
    let onRoad = 0;
    for (const l of world.streetLamps) if (world.roadClearance(l.x, l.y, 30 * M, (r) => r.drivable) < 0.5 * M) onRoad++;
    expect(onRoad).toBe(0);
    expect(world.streetLamps.length).toBeGreaterThan(3000);
  });

  it('parks beside the carriageway, parallel to it, on the side that was asked for', () => {
    const world = new WorldMap(parseOsm(bakedMap()), 'baked');
    let parked = 0;
    for (const [u, v] of [[0.3, 0.3], [0.5, 0.5], [0.62, 0.4], [0.4, 0.7], [0.7, 0.65], [0.25, 0.55]] as const) {
      const road = world.resolveAnchor({ kind: 'rel', u, v, snap: 'road' });
      const spot = world.resolveAnchor({ kind: 'rel', u, v, snap: 'park' });
      const clear = world.roadClearance(spot.x, spot.y, 12 * M, (r) => r.drivable);
      // where there is no room beside the street the anchor falls back to the carriageway
      if (clear <= 0) continue;
      parked++;
      expect(clear).toBeGreaterThan(0.9 * M);
      expect(world.isInsideBuilding(spot.x, spot.y)).toBe(false);
      expect(Math.hypot(spot.x - road.x, spot.y - road.y)).toBeLessThan(9 * M);
      expect(Math.abs(Math.cos(spot.angle - road.angle))).toBeGreaterThan(0.99);
    }
    expect(parked).toBeGreaterThanOrEqual(4);
  });
});
