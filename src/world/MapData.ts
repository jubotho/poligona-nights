import { bboxOf, centroid, M, polylineLength } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import type { AreaKind, Building, BuildingKind, LandArea, Landmark, ParsedMap, Road, RoadClass } from './OsmParser';
import type { StreetLamp } from './StreetLamps';
import type { Crown, ParkingSpot } from './WorldMap';

/**
 * The baked map: the world already built (streets joined into one network, parking
 * places, street lamps, tree crowns: everything `WorldMap` once worked out at every
 * start), cut into square cells so that nobody has to hold all of it. `npm run bake-map`
 * (scripts/map/) writes `index.json` and one file per cell; the game server reads every
 * cell, a browser only the ones round its player (`world/MapStream.ts`).
 *
 * A street, a building or a land area lies in every cell it reaches into, under the same
 * id; a place, a parking spot, a crown or a lamp is in the one cell it stands in.
 */

/** The built world as plain data: what a `WorldMap` indexes without working anything out. */
export interface MapData extends ParsedMap {
  parkingSpots: ParkingSpot[];
  crowns: Crown[];
  lamps: StreetLamp[];
  /**
   * With `noView`: the crowns packed (x, y, r of each, `world/CrownField.ts`), for the
   * simulation alone, where `crowns` is left empty.
   */
  crownsPacked?: Float32Array;
}

/** The format of a baked map: one that says another is not read (a bake from an older or newer build of the game). */
export const MAP_FORMAT = 1;

/** True for the index of a baked map this build can read. */
export function readable(index: MapIndex | null | undefined): index is MapIndex {
  return !!index && index.version === MAP_FORMAT && Array.isArray(index.cells) && index.cells.length > 0 && Array.isArray(index.start);
}

/** `index.json` of a baked map. */
export interface MapIndex {
  version: number;
  /** Changes whenever any cell does; asked for with every cell, so a browser never mixes two bakes. */
  id: string;
  /** A cell's edge in metres. */
  cell: number;
  /** The playable rectangle, and the slightly larger one the geometry reaches to (world px). */
  bounds: AABB;
  extent: AABB;
  /** The cells that hold anything, as `cx_cy`. */
  cells: string[];
  /** The parts of town by name, [name, x, y]: a browser names where its player is without holding the city. */
  districts: [string, number, number][];
  /** Where a new game starts (`WORLD_CONFIG.playerStart` on this map): the cells a page loads first are round it. */
  start: [number, number];
  /** Where the map data is from, as its owner writes it, and when it was fetched. */
  source: string;
  fetched: string;
  counts: Record<string, number>;
}

/**
 * [id, OSM id, highway, class, name, flags (`RF`), lanes, lane width, width, speed, rank, service, points x y…, node ids],
 * and on the deck of a bridge (`Road.level`) [level, then for its first and its last end: the level past it, metres shut].
 */
export type RoadRow = [number, number, string, RoadClass, string, number, number, number, number, number, number, string, number[], number[], [number, number, number, number, number]?];
/** [id, OSM id, kind, raw kind, name, house number, levels, height m, area m², seed, roof label, points x y…]. */
export type BuildingRow = [number, number, BuildingKind, string, string, string, number, number, number, number, string, number[]];
/** [order, id, kind, name, area m², rank, points x y…]. */
export type AreaRow = [number, number, AreaKind, string, number, number, number[]];
/** [order, id, name, kind, x, y, indoor, street]. */
export type PlaceRow = [number, number, string, string, number, number, number, string];
/** [order, x, y, angle, area id, seen in the photos]. */
export type SpotRow = [number, number, number, number, number, number];

/**
 * The whole map seen from far off (`overview.json`): its main streets and big green and
 * water, thinned. A browser that holds only the cells round its player draws its maps
 * from this where it holds none.
 */
export interface OverviewRows {
  /** [id, class, rank, width, name, points x y…] */
  roads: [number, RoadClass, number, number, string, number[]][];
  /** [id, kind, points x y…] */
  areas: [number, AreaKind, number[]][];
}

/** A street or an area of the overview, ready to draw. */
export interface OverviewRoad { id: number; cls: RoadClass; rank: number; width: number; name: string; pts: Vec2[]; bbox: AABB }
export interface OverviewArea { id: number; kind: AreaKind; pts: Vec2[]; bbox: AABB }
export interface Overview { roads: OverviewRoad[]; areas: OverviewArea[] }

/** A line with the points that bend it less than `tol` left out (Douglas and Peucker's way); its ends stay. */
export function thin(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const todo: [number, number][] = [[0, pts.length - 1]];
  while (todo.length > 0) {
    const [a, b] = todo.pop()!;
    const pa = pts[a]!,
      pb = pts[b]!;
    const dx = pb.x - pa.x,
      dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy);
    let far = -1,
      farD = tol;
    for (let i = a + 1; i < b; i++) {
      const p = pts[i]!;
      const d = len < 1e-6 ? Math.hypot(p.x - pa.x, p.y - pa.y) : Math.abs((p.x - pa.x) * dy - (p.y - pa.y) * dx) / len;
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    if (far < 0) continue;
    keep[far] = 1;
    todo.push([a, far], [far, b]);
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/** The overview of a built map: what `cfg` (`MAP_CELLS.overview`) says is seen from far off. */
export function overviewOf(data: Pick<MapData, 'roads' | 'areas'>, cfg: { roadRank: number; areaM2: number; areaKinds: AreaKind[]; roadTol: number; areaTol: number }): OverviewRows {
  const kinds = new Set(cfg.areaKinds);
  const flat = (pts: Vec2[]): number[] => pts.flatMap((p) => [Math.round(p.x), Math.round(p.y)]);
  return {
    roads: data.roads
      .filter((r) => r.drivable && r.rank >= cfg.roadRank)
      .map((r) => [r.id, r.cls, r.rank, Math.round(r.width), r.name, flat(thin(r.pts, cfg.roadTol * M))]),
    areas: data.areas
      .filter((a) => kinds.has(a.kind) && a.area >= cfg.areaM2)
      .map((a) => [a.id, a.kind, flat(thin(a.pts, cfg.areaTol * M))]),
  };
}

export function decodeOverview(rows: OverviewRows): Overview {
  const pts = (flat: number[]): Vec2[] => {
    const out: Vec2[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push({ x: flat[i]!, y: flat[i + 1]! });
    return out;
  };
  return {
    roads: rows.roads.map(([id, cls, rank, width, name, flat]) => {
      const p = pts(flat);
      return { id, cls, rank, width, name, pts: p, bbox: bboxOf(p) };
    }),
    areas: rows.areas.map(([id, kind, flat]) => {
      const p = pts(flat);
      return { id, kind, pts: p, bbox: bboxOf(p) };
    }),
  };
}

/** Bits of a `RoadRow`'s flags. */
const RF = { oneway: 1, drivable: 2, traffic: 4, foot: 8, construction: 16, unpaved: 32, bridge: 64 } as const;

/** One cell's file (or the whole map, uncut). Lists are in the map's own order. */
export interface CellRows {
  roads: RoadRow[];
  buildings: BuildingRow[];
  areas: AreaRow[];
  landmarks: PlaceRow[];
  busStops: PlaceRow[];
  parking: SpotRow[];
  /** x, y, radius m of each crown; x, y, angle of each lamp. */
  crowns: number[];
  lamps: number[];
}

/** A cell as the world holds it. */
export interface CellData {
  roads: Road[];
  buildings: Building[];
  areas: LandArea[];
  landmarks: Landmark[];
  busStops: Landmark[];
  parking: ParkingSpot[];
  crowns: Crown[];
  lamps: StreetLamp[];
}

export const cellKey = (cx: number, cy: number): string => `${cx}_${cy}`;

/** A tenth of a world px (7 mm): what a baked coordinate keeps. */
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;

function flat(pts: readonly Vec2[]): number[] {
  const out: number[] = [];
  for (const p of pts) out.push(r1(p.x), r1(p.y));
  return out;
}

function points(xy: readonly number[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) out.push({ x: xy[i]!, y: xy[i + 1]! });
  return out;
}

// ------------------------------------------------------------------ writing
/** The built world as rows, uncut. Road node ids are renumbered from zero: they only join streets. */
export function encodeMap(data: MapData): CellRows {
  const node = new Map<number, number>();
  const nodeId = (id: number): number => {
    let n = node.get(id);
    if (n === undefined) node.set(id, (n = node.size));
    return n;
  };
  const place = (l: Landmark, i: number): PlaceRow => [i, l.id, l.name, l.kind, r1(l.x), r1(l.y), l.indoor ? 1 : 0, l.street ?? ''];
  return {
    roads: data.roads.map((r) => {
      const row: RoadRow = [
        r.id, r.osmId, r.highway, r.cls, r.name,
        (r.oneway ? RF.oneway : 0) | (r.drivable ? RF.drivable : 0) | (r.traffic ? RF.traffic : 0) | (r.foot ? RF.foot : 0) |
          (r.construction ? RF.construction : 0) | (r.unpaved ? RF.unpaved : 0) | (r.bridge ? RF.bridge : 0),
        r.lanes, r3(r.laneWidth), r3(r.width), r3(r.speed), r.rank, r.service, flat(r.pts), r.nodeIds.map(nodeId),
      ];
      if (r.level > 0 && r.ends) row.push([r.level, r.ends[0].to, r.ends[0].shut, r.ends[1].to, r.ends[1].shut]);
      return row;
    }),
    buildings: data.buildings.map((b) => [b.id, b.osmId, b.kind, b.rawKind, b.name, b.houseNumber, b.levels, r3(b.height), r1(b.area), b.seed, b.label ?? '', flat(b.pts)]),
    areas: data.areas.map((a, i) => [i, a.id, a.kind, a.name, r1(a.area), a.rank, flat(a.pts)]),
    landmarks: data.landmarks.map(place),
    busStops: data.busStops.map(place),
    parking: data.parkingSpots.map((s, i) => [i, r1(s.x), r1(s.y), r3(s.angle), s.area, s.photo ? 1 : 0]),
    crowns: data.crowns.flatMap((c) => [r1(c.x), r1(c.y), r1(c.r)]),
    lamps: data.lamps.flatMap((l) => [r1(l.x), r1(l.y), r3(l.angle)]),
  };
}

/** The map's rows cut into cells of `cell` metres, by `cx_cy`; only cells within `extent` (a park may reach far past the map). */
/** A polygon (x y…) cut to a rectangle (Sutherland and Hodgman's way); empty when nothing of it is inside. */
export function clipToRect(xy: number[], minX: number, minY: number, maxX: number, maxY: number): number[] {
  // each side in turn: keep what is on its inner side, adding the points where the outline crosses it
  const side = (inp: number[], inside: (x: number, y: number) => boolean, cross: (ax: number, ay: number, bx: number, by: number) => [number, number]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < inp.length; i += 2) {
      const ax = inp[i]!,
        ay = inp[i + 1]!;
      const j = (i + 2) % inp.length;
      const bx = inp[j]!,
        by = inp[j + 1]!;
      const a = inside(ax, ay),
        b = inside(bx, by);
      if (a) out.push(ax, ay);
      if (a !== b) out.push(...cross(ax, ay, bx, by));
    }
    return out;
  };
  const atX = (x: number) => (ax: number, ay: number, bx: number, by: number): [number, number] => [x, ay + ((by - ay) * (x - ax)) / (bx - ax)];
  const atY = (y: number) => (ax: number, ay: number, bx: number, by: number): [number, number] => [ax + ((bx - ax) * (y - ay)) / (by - ay), y];
  let out = side(xy, (x) => x >= minX, atX(minX));
  out = side(out, (x) => x <= maxX, atX(maxX));
  out = side(out, (_, y) => y >= minY, atY(minY));
  out = side(out, (_, y) => y <= maxY, atY(maxY));
  return out.length >= 6 ? out.map((v) => Math.round(v * 10) / 10) : [];
}

/**
 * Cuts the built map into cells. `wide`: a land area reaching into more than `cells`
 * cells is cut into a piece a cell (each an area of its own, with the whole's kind, name
 * and size), the pieces overlapping by `seam` metres.
 */
export function cutCells(all: CellRows, cell: number, extent: AABB, wide: { cells: number; seam: number } = { cells: Infinity, seam: 0 }): Map<string, CellRows> {
  const size = cell * M;
  const x0 = Math.floor(extent.minX / size),
    x1 = Math.floor(extent.maxX / size),
    y0 = Math.floor(extent.minY / size),
    y1 = Math.floor(extent.maxY / size);
  /** Every cell (`cx_cy`) a rectangle reaches into. */
  const cellsOf = (minX: number, minY: number, maxX: number, maxY: number, into: Set<string>): void => {
    for (let cx = Math.max(x0, Math.floor(minX / size)); cx <= Math.min(x1, Math.floor(maxX / size)); cx++) {
      for (let cy = Math.max(y0, Math.floor(minY / size)); cy <= Math.min(y1, Math.floor(maxY / size)); cy++) into.add(cellKey(cx, cy));
    }
  };
  const cells = new Map<string, CellRows>();
  const at = (key: string): CellRows => {
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { roads: [], buildings: [], areas: [], landmarks: [], busStops: [], parking: [], crowns: [], lamps: [] }));
    return c;
  };
  const clampC = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.floor(v / size)));
  const point = (x: number, y: number): CellRows => at(cellKey(clampC(x, x0, x1), clampC(y, y0, y1)));
  const keys = new Set<string>();
  for (const r of all.roads) {
    // a street lies in the cells its pieces pass, not in the whole box round it
    keys.clear();
    const xy = r[12];
    for (let i = 0; i + 3 < xy.length; i += 2) {
      cellsOf(Math.min(xy[i]!, xy[i + 2]!), Math.min(xy[i + 1]!, xy[i + 3]!), Math.max(xy[i]!, xy[i + 2]!), Math.max(xy[i + 1]!, xy[i + 3]!), keys);
    }
    for (const k of keys) at(k).roads.push(r);
  }
  const boxed = <T>(rows: T[], xyOf: (row: T) => number[], into: (c: CellRows) => T[]): void => {
    for (const row of rows) {
      const b = bboxOf(points(xyOf(row)));
      keys.clear();
      cellsOf(b.minX, b.minY, b.maxX, b.maxY, keys);
      for (const k of keys) into(at(k)).push(row);
    }
  };
  boxed(all.buildings, (b) => b[11], (c) => c.buildings);
  // the areas, the wide ones in pieces: a piece gets an id of its own past the last area's, and
  // a place in the order right after the whole's
  let pieceId = all.areas.reduce((m, a) => Math.max(m, a[1]), 0) + 1;
  const seam = wide.seam * M;
  const whole: AreaRow[] = [];
  for (const a of all.areas) {
    const b = bboxOf(points(a[6]));
    keys.clear();
    cellsOf(b.minX, b.minY, b.maxX, b.maxY, keys);
    if (keys.size <= wide.cells) {
      whole.push(a);
      continue;
    }
    let n = 0;
    for (const k of [...keys].sort()) {
      const [cx, cy] = k.split('_').map(Number) as [number, number];
      const xy = clipToRect(a[6], cx * size - seam, cy * size - seam, (cx + 1) * size + seam, (cy + 1) * size + seam);
      if (xy.length > 0) at(k).areas.push([a[0] + ++n / 65536, pieceId++, a[2], a[3], a[4], a[5], xy]);
    }
  }
  boxed(whole, (a) => a[6], (c) => c.areas);
  for (const c of cells.values()) c.areas.sort((p, q) => p[0] - q[0]);
  for (const l of all.landmarks) point(l[4], l[5]).landmarks.push(l);
  for (const l of all.busStops) point(l[4], l[5]).busStops.push(l);
  for (const s of all.parking) point(s[1], s[2]).parking.push(s);
  for (let i = 0; i + 2 < all.crowns.length; i += 3) point(all.crowns[i]!, all.crowns[i + 1]!).crowns.push(all.crowns[i]!, all.crowns[i + 1]!, all.crowns[i + 2]!);
  for (let i = 0; i + 2 < all.lamps.length; i += 3) point(all.lamps[i]!, all.lamps[i + 1]!).lamps.push(all.lamps[i]!, all.lamps[i + 1]!, all.lamps[i + 2]!);
  return cells;
}

// ------------------------------------------------------------------ reading
function roadOf(r: RoadRow): Road {
  const pts = points(r[12]);
  const f = r[5];
  const deck = r[14];
  const road: Road = {
    id: r[0], osmId: r[1], highway: r[2], cls: r[3], name: r[4], pts, nodeIds: r[13],
    oneway: (f & RF.oneway) !== 0, lanes: r[6], laneWidth: r[7], width: r[8],
    drivable: (f & RF.drivable) !== 0, traffic: (f & RF.traffic) !== 0, foot: (f & RF.foot) !== 0,
    construction: (f & RF.construction) !== 0, unpaved: (f & RF.unpaved) !== 0, bridge: (f & RF.bridge) !== 0,
    level: deck ? deck[0] : 0,
    service: r[11], speed: r[9], rank: r[10], length: polylineLength(pts), bbox: bboxOf(pts),
  };
  if (deck) road.ends = [{ to: deck[1], shut: deck[2] }, { to: deck[3], shut: deck[4] }];
  return road;
}

function buildingOf(b: BuildingRow): Building {
  const pts = points(b[11]);
  const out: Building = {
    id: b[0], osmId: b[1], kind: b[2], rawKind: b[3], name: b[4], houseNumber: b[5], pts, levels: b[6], height: b[7],
    canopy: b[2] === 'canopy', bbox: bboxOf(pts), center: centroid(pts), area: b[8], seed: b[9],
  };
  if (b[10]) out.label = b[10];
  return out;
}

function areaOf(a: AreaRow): LandArea {
  const pts = points(a[6]);
  return { id: a[1], kind: a[2], name: a[3], pts, bbox: bboxOf(pts), area: a[4], rank: a[5] };
}

const placeOf = (l: PlaceRow): Landmark => ({ id: l[1], name: l[2], kind: l[3], x: l[4], y: l[5], indoor: l[6] === 1, street: l[7] });

function spotOf(s: SpotRow): ParkingSpot {
  const out: ParkingSpot = { x: s[1], y: s[2], angle: s[3], area: s[4], used: false };
  if (s[5]) out.photo = true;
  return out;
}

function crownsOf(xyr: readonly number[]): Crown[] {
  const out: Crown[] = [];
  for (let i = 0; i + 2 < xyr.length; i += 3) out.push({ x: xyr[i]!, y: xyr[i + 1]!, r: xyr[i + 2]! });
  return out;
}

function lampsOf(xya: readonly number[]): StreetLamp[] {
  const out: StreetLamp[] = [];
  for (let i = 0; i + 2 < xya.length; i += 3) out.push({ x: xya[i]!, y: xya[i + 1]!, angle: xya[i + 2]! });
  return out;
}

/** What a server needs none of: a browser draws them, the simulation never asks. */
export interface DecodeOptions {
  /** Leave out the tree crowns and the street lamps (the 3D view's). */
  noView?: boolean;
}

/** One cell's rows as the world holds them. */
export function decodeCell(c: CellRows, opts: DecodeOptions = {}): CellData {
  return {
    roads: c.roads.map(roadOf),
    buildings: c.buildings.map(buildingOf),
    areas: c.areas.map(areaOf),
    landmarks: c.landmarks.map(placeOf),
    busStops: c.busStops.map(placeOf),
    parking: c.parking.map(spotOf),
    crowns: opts.noView ? [] : crownsOf(c.crowns),
    lamps: opts.noView ? [] : lampsOf(c.lamps),
  };
}

/** Rows of several cells as one list in the map's order, each id once. */
function joined<T extends number[] | [number, ...unknown[]]>(cells: readonly CellRows[], rows: (c: CellRows) => T[]): T[] {
  const seen = new Map<number, T>();
  for (const c of cells) for (const row of rows(c)) seen.set(row[0] as number, row);
  return [...seen.values()].sort((a, b) => (a[0] as number) - (b[0] as number));
}

/** The whole map from all of its cells (the game server, a game alone): as it was before it was cut. */
export function joinCells(index: Pick<MapIndex, 'bounds' | 'extent'>, cells: readonly CellRows[], opts: DecodeOptions = {}): MapData {
  return {
    bounds: index.bounds,
    extent: index.extent,
    roads: joined(cells, (c) => c.roads).map(roadOf),
    buildings: joined(cells, (c) => c.buildings).map(buildingOf),
    areas: joined(cells, (c) => c.areas).map(areaOf),
    landmarks: joined(cells, (c) => c.landmarks).map(placeOf),
    busStops: joined(cells, (c) => c.busStops).map(placeOf),
    parkingSpots: joined(cells, (c) => c.parking).map(spotOf),
    crowns: opts.noView ? [] : cells.flatMap((c) => crownsOf(c.crowns)),
    lamps: opts.noView ? [] : cells.flatMap((c) => lampsOf(c.lamps)),
    ...(opts.noView ? { crownsPacked: packCrowns(cells) } : {}),
  };
}

/** Every cell's crowns in one array (x, y, r), never as objects: a city has millions. */
function packCrowns(cells: readonly CellRows[]): Float32Array {
  let n = 0;
  for (const c of cells) n += c.crowns.length;
  const out = new Float32Array(n);
  let at = 0;
  for (const c of cells) {
    out.set(c.crowns, at);
    at += c.crowns.length;
  }
  return out;
}
