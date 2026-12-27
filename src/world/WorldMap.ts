import { CrownField } from './CrownField';
import { districts } from './Districts';
import { HOME_AREA, inDistrict, inHomeArea } from './GeoProjection';
import { bboxOf, clamp, closestT, M, pointInPolygon, segmentIntersectT } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { Anchors } from './Anchors';
import type { ImageryManifest } from './Imagery';
import type { CellData, MapData, MapIndex, Overview } from './MapData';
import { Decks } from './Decks';
import { NavGraph } from './NavGraph';
import type { NavEdge } from './NavGraph';
import type { AreaKind, Building, LandArea, Landmark, ParsedMap, Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';
import { buildParking, stitchRoadIslands } from './WorldDressing';
import { buildPhotoParking } from './PhotoParking';
import { buildStreetLamps } from './StreetLamps';
import type { StreetLamp } from './StreetLamps';

/** OSM `place` values that name a part of town. */
export const DISTRICT_PLACES = new Set(['suburb', 'quarter', 'neighbourhood']);

export type MapSource = 'baked' | 'overpass' | 'procedural';

/**
 * A place in the world described by *what it is* rather than raw coordinates.
 * Quests, payphones and spawn points use these so content stays valid for any map.
 */
export type AnchorSpec = (
  /**
   * A named place; `street` (its mapped address) picks one of several of that name, `id`
   * (its OSM id) exactly one: jobs made up on the street name the very place they picked.
   */
  | { kind: 'landmark'; name: string; street?: string; id?: number }
  | { kind: 'road'; name: string; t?: number }
  | { kind: 'junction'; a: string; b: string }
  | { kind: 'rel'; u: number; v: number }
  | { kind: 'near'; of: AnchorSpec; dist: number; bearing?: number }
  /** A named place of an airport or round it (`spots` in `src/data/airports.ts`): nowhere on a map that does not hold it. */
  | { kind: 'airport'; airport: string; spot: string }
) & {
  /**
   * road = on the carriageway, curb (and open, the same) = on the pavement, in the open: clear
   * of trees, bushes and lawns (`world/OpenSpots.ts`), park = parked beside the carriageway
   * and parallel to it, yard = hidden service road, lane = in the lane of the nearest
   * carriageway whatever its class (a boulevard too), facing the way it drives, none = as is.
   */
  snap?: 'road' | 'curb' | 'open' | 'park' | 'yard' | 'lane' | 'none';
  fallback?: AnchorSpec;
  /** What the player reads for this place (`{place}`, the HUD), when not its name on the map. */
  label?: string;
};

export interface ResolvedAnchor {
  x: number;
  y: number;
  angle: number;
  label: string;
}

export interface Contact {
  nx: number;
  ny: number;
  depth: number;
  building: Building | null;
}
export interface RayHit {
  t: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
  building: Building;
}

/** A tree crown seen in the aerial photos: world px, radius in metres. */
export interface Crown { x: number; y: number; r: number }

/** Where a car may be parked. `photo`: a real car stands there in the aerial photos. */
export interface ParkingSpot { x: number; y: number; angle: number; area: number; used: boolean; photo?: boolean }

export type GroundKind = 'road' | 'ground' | AreaKind;

/** How far a point is from the middle of the home district (world px). */
const homeDist = (p: { x: number; y: number }): number => Math.hypot(p.x - (HOME_AREA.minX + HOME_AREA.maxX) / 2, p.y - (HOME_AREA.minY + HOME_AREA.maxY) / 2);

/** A street, building or area of a streamed map, and how many of its cells hold it. */
interface Held<T> {
  item: T;
  n: number;
}

/** Optional real-world extras baked next to the street data. */
export interface WorldExtras {
  /** Aerial imagery manifest (the renderers stream the tiles). */
  imagery?: ImageryManifest | null;
  /** Parked cars detected in the imagery: where the game parks its own (either way round). */
  photoCars?: { x: number; y: number; angle: number }[];
  /** Tree crowns detected in the imagery. */
  crowns?: Crown[];
  /** The same, packed (x, y, r of each): how the game server holds a city's (`CrownField`). */
  crownsPacked?: Float32Array;
}

/** What a world from the baked map is given instead of working it out (`MapData`, or nothing yet: a streamed map). */
interface Baked {
  parkingSpots: ParkingSpot[];
  lamps: StreetLamp[];
  /** Only the cells round a player are held, and they come and go. */
  partial?: boolean;
  /** The parts of town by name, from the map's index (a streamed map never holds them all). */
  districts?: { name: string; x: number; y: number }[];
  /** How much the whole map holds, from its index. */
  counts?: Record<string, number>;
}

const BUILDING_CELL = 30 * M;

/**
 * The map the game is played on: streets, buildings, land, places, parking, lamps, and
 * the questions the simulation and the view ask of them (walls, roads, anchors, routes).
 *
 * It comes in three ways. From raw street data (`new WorldMap(parseOsm(…))`: the bake, the
 * fallback maps, tests) it works the world out: joins road islands, lays parking and
 * lamps. From the baked map (`fromData`: the game server, a game alone) it only indexes
 * what the bake worked out. Streamed (`streamed`: a browser in the shared world) it
 * holds just the cells round its player, which come and go (`addCell` / `removeCell`).
 */
export class WorldMap {
  readonly bounds: AABB;
  readonly extent: AABB;
  /** Everything held, in the map's own order. A streamed map's lists change with its cells: never keep one, ask again (`rev`). */
  roads: Road[];
  buildings: Building[];
  areas: LandArea[];
  landmarks: Landmark[];
  busStops: Landmark[];
  readonly source: MapSource;
  /** Streamed: only the cells round a player are here. Ask it about near things, never about the whole city. */
  readonly partial: boolean;
  /** Goes up each time a cell comes or goes: what was worked out from the lists is worked out again. */
  rev = 0;

  readonly buildingGrid = new SpatialHashGrid<Building>(BUILDING_CELL);
  readonly roadGrid = new SpatialHashGrid<Road>(BUILDING_CELL);
  readonly areaGrid = new SpatialHashGrid<LandArea>(BUILDING_CELL * 2);
  /** Tree crowns from the aerial photos (none without them): the 3D view keeps them off the ground. */
  crowns: Crown[];
  readonly crownGrid = new SpatialHashGrid<Crown>(BUILDING_CELL);
  /** The crowns packed, where the world holds them so (the game server); else null and `crownGrid` has them. */
  readonly crownField: CrownField | null;

  /** Is (x, y) within `gap` (world px) of a tree crown's edge? */
  nearCrown(x: number, y: number, gap: number): boolean {
    if (this.crownField?.near(x, y, gap)) return true;
    for (const c of this.crownGrid.query(x - gap, y - gap, x + gap, y + gap)) if (Math.hypot(c.x - x, c.y - y) < c.r * M + gap) return true;
    return false;
  }

  parkingSpots: ParkingSpot[] = [];
  /** Aerial imagery of this map, when it has been baked. */
  readonly imagery: ImageryManifest | null;

  /** Every road touching each OSM node, with the index of the node along it. */
  readonly nodeRoads = new Map<number, { road: Road; i: number }[]>();
  private readonly anchors = new Anchors(this);
  private lamps: StreetLamp[] | null = null;
  private readonly counts: Record<string, number> | null;
  /**
   * The whole map from far off (`MapData.ts`), on a streamed map once it has come: the
   * maps draw it where this browser holds no cells. A picture only: nothing is steered by it.
   */
  overview: Overview | null = null;
  /**
   * A streamed map with a cell right round its player still to come (`MapStream` says):
   * what is measured against the buildings here (the ground under the 3D view) waits.
   */
  settling = false;
  /**
   * How often a streamed map was asked for a place by its name. It holds only a part of
   * the map, so its answer is not the game server's: once in the shared world a browser
   * must never ask (the server tells it), and `npm run smoke` checks this stays still.
   */
  asks = 0;
  private lampGrid: SpatialHashGrid<StreetLamp> | null = null;
  private navs: { nav: NavGraph; ped: NavGraph; rev: number } | null = null;
  private deckMap: { decks: Decks; rev: number } | null = null;
  /** A streamed map's cells, and how many of them hold each street, building and area. */
  private cells = new Map<string, CellData>();
  private held = { roads: new Map<number, Held<Road>>(), buildings: new Map<number, Held<Building>>(), areas: new Map<number, Held<LandArea>>() };
  private tmpB: Building[] = [];
  private tmpR: Road[] = [];

  /** True when this map holds the street (`area`: the land area) of that id: always, unless streamed. */
  holds(id: number, area = false): boolean {
    return !this.partial || (area ? this.held.areas : this.held.roads).has(id);
  }

  /** Street lamps along the roads (from the bake; laid out the first time they are asked for on a map with none). */
  get streetLamps(): StreetLamp[] {
    return (this.lamps ??= buildStreetLamps(
      this.roads,
      (x, y) => this.isInsideBuilding(x, y),
      (x, y) => this.roadClearance(x, y, 30 * M, (r) => r.drivable),
    ));
  }

  /** The lamps within `r` of a point (world px), into `out`. */
  lampsNear(x: number, y: number, r: number, out: StreetLamp[] = []): StreetLamp[] {
    if (!this.lampGrid) {
      this.lampGrid = new SpatialHashGrid<StreetLamp>(40 * M);
      for (const l of this.streetLamps) this.lampGrid.insert(l, l.x, l.y, l.x, l.y);
    }
    return this.lampGrid.queryRadius(x, y, r, out);
  }

  /** The bridges' decks: who is on one, and what holds them there. Of a streamed map: of the roads it holds now. */
  get decks(): Decks {
    if (!this.deckMap || this.deckMap.rev !== this.rev) this.deckMap = { decks: new Decks(this.roads), rev: this.rev };
    return this.deckMap.decks;
  }

  /** Drivable graph (traffic, police, GPS). Of a streamed map: of what it holds now, built again after its cells change. */
  get nav(): NavGraph {
    return this.graphs().nav;
  }
  /** Walkable graph (footways + streets with pavements). */
  get pedNav(): NavGraph {
    return this.graphs().ped;
  }

  /** The whole map from the bake: nothing is worked out, only indexed. */
  static fromData(data: MapData, source: MapSource = 'baked', imagery: ImageryManifest | null = null): WorldMap {
    return new WorldMap(data, source, { imagery, crowns: data.crowns, crownsPacked: data.crownsPacked }, data);
  }

  /** A baked map to be streamed, empty: its cells are given as the player moves (`addCell`). */
  static streamed(index: Pick<MapIndex, 'bounds' | 'extent' | 'districts'> & Partial<Pick<MapIndex, 'counts'>>, imagery: ImageryManifest | null = null): WorldMap {
    const empty: ParsedMap = { bounds: index.bounds, extent: index.extent, roads: [], buildings: [], areas: [], landmarks: [], busStops: [] };
    const districts = index.districts.map(([name, x, y]) => ({ name, x, y }));
    return new WorldMap(empty, 'baked', { imagery }, { parkingSpots: [], lamps: [], partial: true, districts, counts: index.counts });
  }

  constructor(parsed: ParsedMap, source: MapSource = 'baked', extras: WorldExtras = {}, baked: Baked | null = null) {
    this.imagery = extras.imagery ?? null;
    this.partial = baked?.partial ?? false;
    this.counts = baked?.counts ?? null;
    this.districts = baked?.districts;
    this.crowns = extras.crowns ?? [];
    for (const c of this.crowns) this.indexCrown(c);
    this.crownField = extras.crownsPacked?.length ? new CrownField(extras.crownsPacked) : null;
    this.bounds = parsed.bounds;
    this.extent = parsed.extent;
    this.roads = parsed.roads;
    this.buildings = parsed.buildings;
    this.areas = parsed.areas;
    this.landmarks = parsed.landmarks;
    this.busStops = parsed.busStops;
    this.source = source;

    for (const b of this.buildings) this.indexBuilding(b);
    if (!baked) stitchRoadIslands(this);
    for (const r of this.roads) this.indexRoad(r);
    for (const a of this.areas) this.indexArea(a);
    if (!baked) for (const lm of this.landmarks) lm.indoor = lm.kind !== 'building' && lm.kind !== 'block' && this.isInsideBuilding(lm.x, lm.y);

    if (!this.partial) this.graphs();

    if (baked) {
      this.parkingSpots = baked.parkingSpots;
      this.lamps = baked.lamps;
    } else if (extras.photoCars?.length) {
      // where the photos were taken, cars stand where they show them; past their edge (a map
      // wider than the photos), in the bays laid over mapped car parks
      buildPhotoParking(this, extras.photoCars);
      const photos = bboxOf(extras.photoCars);
      const edge = 100 * M;
      buildParking(this, { minX: photos.minX - edge, minY: photos.minY - edge, maxX: photos.maxX + edge, maxY: photos.maxY + edge });
    } else buildParking(this);
  }

  private indexBuilding(b: Building): void {
    this.buildingGrid.insert(b, b.bbox.minX, b.bbox.minY, b.bbox.maxX, b.bbox.maxY);
  }
  private indexRoad(r: Road): void {
    const h = r.width / 2;
    this.roadGrid.insert(r, r.bbox.minX - h, r.bbox.minY - h, r.bbox.maxX + h, r.bbox.maxY + h);
    r.nodeIds.forEach((id, i) => {
      let list = this.nodeRoads.get(id);
      if (!list) this.nodeRoads.set(id, (list = []));
      list.push({ road: r, i });
    });
  }
  private indexArea(a: LandArea): void {
    this.areaGrid.insert(a, a.bbox.minX, a.bbox.minY, a.bbox.maxX, a.bbox.maxY);
  }
  private indexCrown(c: Crown): void {
    this.crownGrid.insert(c, c.x - c.r * M, c.y - c.r * M, c.x + c.r * M, c.y + c.r * M);
  }

  private graphs(): { nav: NavGraph; ped: NavGraph; rev: number } {
    if (this.navs && this.navs.rev === this.rev) return this.navs;
    const blocked = (e: NavEdge): boolean => this.segmentBlocked(e.from.x, e.from.y, e.to.x, e.to.y);
    const isExit = (n: { x: number; y: number }): boolean => !this.inBounds(n.x, n.y, -4 * M);
    const nav = NavGraph.fromRoads(this.roads, (r) => (r as Road).drivable);
    nav.removeEdges(blocked);
    nav.finalize(isExit);
    const ped = NavGraph.fromRoads(this.roads, (r) => {
      const road = r as Road;
      if (road.construction) return false;
      return road.foot || (road.drivable && road.cls !== 'trunk' && road.cls !== 'primary' && road.cls !== 'link');
    });
    ped.removeEdges(blocked);
    ped.finalize(isExit);
    return (this.navs = { nav, ped, rev: this.rev });
  }

  // ------------------------------------------------------------------ cells
  /** A streamed map's cells, as `cx_cy`. */
  get cellKeys(): IterableIterator<string> {
    return this.cells.keys();
  }
  hasCell(key: string): boolean {
    return this.cells.has(key);
  }

  /** A streamed map takes a cell: what it holds joins the lists and the grids (a street already here from a neighbour stays one). */
  addCell(key: string, cell: CellData): void {
    if (!this.partial) throw new Error('only a streamed map takes cells');
    if (this.cells.has(key)) return;
    const take = <T extends { id: number }>(by: Map<number, Held<T>>, item: T, list: T[], index: (t: T) => void): T => {
      const h = by.get(item.id);
      if (h) {
        h.n++;
        return h.item;
      }
      by.set(item.id, { item, n: 1 });
      list.push(item);
      index(item);
      return item;
    };
    const own: CellData = {
      roads: cell.roads.map((r) => take(this.held.roads, r, this.roads, (x) => this.indexRoad(x))),
      buildings: cell.buildings.map((b) => take(this.held.buildings, b, this.buildings, (x) => this.indexBuilding(x))),
      areas: cell.areas.map((a) => take(this.held.areas, a, this.areas, (x) => this.indexArea(x))),
      landmarks: cell.landmarks, busStops: cell.busStops, parking: cell.parking, crowns: cell.crowns, lamps: cell.lamps,
    };
    this.landmarks.push(...own.landmarks);
    this.busStops.push(...own.busStops);
    this.parkingSpots.push(...own.parking);
    for (const c of own.crowns) {
      this.crowns.push(c);
      this.indexCrown(c);
    }
    const lamps = this.streetLamps;
    for (const l of own.lamps) {
      lamps.push(l);
      this.lampGrid?.insert(l, l.x, l.y, l.x, l.y);
    }
    this.cells.set(key, own);
    this.changed();
  }

  /** A streamed map lets a cell go: what no other cell of it holds leaves the lists and the grids. */
  removeCell(key: string): void {
    const own = this.cells.get(key);
    if (!own) return;
    this.cells.delete(key);
    const gone = new Set<unknown>();
    const drop = <T extends { id: number }>(by: Map<number, Held<T>>, item: T, unindex: (t: T) => void): void => {
      const h = by.get(item.id);
      if (!h || --h.n > 0) return;
      by.delete(item.id);
      unindex(h.item);
      gone.add(h.item);
    };
    for (const r of own.roads) {
      drop(this.held.roads, r, (x) => {
        this.roadGrid.remove(x);
        for (const id of x.nodeIds) {
          const left = this.nodeRoads.get(id)?.filter((e) => e.road !== x);
          if (left?.length) this.nodeRoads.set(id, left);
          else this.nodeRoads.delete(id);
        }
      });
    }
    for (const b of own.buildings) drop(this.held.buildings, b, (x) => this.buildingGrid.remove(x));
    for (const a of own.areas) drop(this.held.areas, a, (x) => this.areaGrid.remove(x));
    for (const c of own.crowns) this.crownGrid.remove(c);
    for (const l of own.lamps) this.lampGrid?.remove(l);
    for (const list of [own.landmarks, own.busStops, own.parking, own.crowns, own.lamps]) for (const item of list) gone.add(item);
    const keep = <T>(list: T[]): T[] => list.filter((item) => !gone.has(item));
    this.roads = keep(this.roads);
    this.buildings = keep(this.buildings);
    this.areas = keep(this.areas);
    this.landmarks = keep(this.landmarks);
    this.busStops = keep(this.busStops);
    this.parkingSpots = keep(this.parkingSpots);
    this.crowns = keep(this.crowns);
    this.lamps = keep(this.streetLamps);
    this.changed();
  }

  private changed(): void {
    this.rev++;
    this.byId = undefined;
    this.anchors.forget();
    // the road graphs were of the cells held before: built again only if someone asks
    this.navs = null;
  }

  get stats(): Record<string, number | string> {
    // of a streamed map: the whole map's, as its index counts them (it holds only a part)
    const all = this.counts;
    if (this.partial && all) return { source: this.source, roads: all.roads ?? 0, buildings: all.buildings ?? 0, navNodes: all.junctions ?? 0 };
    return {
      source: this.source,
      roads: this.roads.length,
      drivableRoads: this.roads.filter((r) => r.drivable).length,
      buildings: this.buildings.length,
      areas: this.areas.length,
      landmarks: this.landmarks.length,
      navNodes: this.nav.nodes.length,
      navEdges: this.nav.edges.length,
      coreNodes: this.nav.nodes.filter((n) => n.core).length,
      parkingSpots: this.parkingSpots.length,
    };
  }

  // ----------------------------------------------------------------- bounds
  inBounds(x: number, y: number, margin = 0): boolean {
    const b = this.bounds;
    return x >= b.minX + margin && x <= b.maxX - margin && y >= b.minY + margin && y <= b.maxY - margin;
  }
  clampToBounds(p: Vec2, margin = 8 * M): Vec2 {
    const b = this.bounds;
    return { x: clamp(p.x, b.minX + margin, b.maxX - margin), y: clamp(p.y, b.minY + margin, b.maxY - margin) };
  }

  // -------------------------------------------------------------- collision
  isInsideBuilding(x: number, y: number): boolean {
    const list = this.buildingGrid.query(x, y, x, y, (this.tmpB.length = 0, this.tmpB));
    for (const b of list) {
      if (b.canopy) continue;
      if (x < b.bbox.minX || x > b.bbox.maxX || y < b.bbox.minY || y > b.bbox.maxY) continue;
      if (pointInPolygon(x, y, b.pts)) return true;
    }
    return false;
  }

  /**
   * Deepest penetration of a circle into solid buildings. Normal points out of the wall.
   * `above`: the circle is this high (m) over the ground, so lower buildings are flown over.
   */
  circleVsBuildings(x: number, y: number, r: number, out: Contact, above = 0): boolean {
    const list = this.buildingGrid.query(x - r, y - r, x + r, y + r, (this.tmpB.length = 0, this.tmpB));
    let found = false;
    out.depth = 0;
    for (const b of list) {
      if (b.canopy || (above > 0 && b.height <= above)) continue;
      const bb = b.bbox;
      if (x + r < bb.minX || x - r > bb.maxX || y + r < bb.minY || y - r > bb.maxY) continue;
      const pts = b.pts;
      let bestD2 = Infinity,
        bx = 0,
        by = 0;
      for (let i = 0, n = pts.length; i < n; i++) {
        const a = pts[i]!,
          c = pts[(i + 1) % n]!;
        const t = closestT(x, y, a.x, a.y, c.x, c.y);
        const px = a.x + (c.x - a.x) * t,
          py = a.y + (c.y - a.y) * t;
        const d2 = (px - x) * (px - x) + (py - y) * (py - y);
        if (d2 < bestD2) {
          bestD2 = d2;
          bx = px;
          by = py;
        }
      }
      const d = Math.sqrt(bestD2);
      const inside = pointInPolygon(x, y, pts);
      if (!inside && d >= r) continue;
      const depth = inside ? r + d : r - d;
      if (depth > out.depth) {
        const inv = d > 1e-4 ? 1 / d : 0;
        // outside: push away from the wall; inside: push through the nearest wall
        out.nx = inside ? (bx - x) * inv : (x - bx) * inv;
        out.ny = inside ? (by - y) * inv : (y - by) * inv;
        if (inv === 0) {
          out.nx = 1;
          out.ny = 0;
        }
        out.depth = depth;
        out.building = b;
        found = true;
      }
    }
    return found;
  }

  /** First solid wall hit by the segment A→B. */
  raycast(ax: number, ay: number, bx: number, by: number): RayHit | null {
    const list = this.buildingGrid.query(
      Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (this.tmpB.length = 0, this.tmpB),
    );
    let best: RayHit | null = null;
    for (const b of list) {
      if (b.canopy) continue;
      const pts = b.pts;
      for (let i = 0, n = pts.length; i < n; i++) {
        const c = pts[i]!,
          d = pts[(i + 1) % n]!;
        const t = segmentIntersectT(ax, ay, bx, by, c.x, c.y, d.x, d.y);
        if (t < 0 || (best && t >= best.t)) continue;
        const ex = d.x - c.x,
          ey = d.y - c.y;
        const l = Math.hypot(ex, ey) || 1;
        best = { t, x: ax + (bx - ax) * t, y: ay + (by - ay) * t, nx: ey / l, ny: -ex / l, building: b };
      }
    }
    return best;
  }

  lineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    return this.raycast(ax, ay, bx, by) === null;
  }

  /** True when a wall stands between the two points. */
  segmentBlocked(ax: number, ay: number, bx: number, by: number): boolean {
    return this.raycast(ax, ay, bx, by) !== null || this.isInsideBuilding((ax + bx) / 2, (ay + by) / 2);
  }

  // ------------------------------------------------------------ road lookup
  /** Signed clearance to the nearest road surface (negative = on a road). */
  roadClearance(x: number, y: number, radius = 14 * M, pred?: (r: Road) => boolean): number {
    const list = this.roadGrid.queryRadius(x, y, radius, (this.tmpR.length = 0, this.tmpR));
    let best = radius;
    for (const r of list) {
      if (pred && !pred(r)) continue;
      const pts = r.pts;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!,
          b = pts[i + 1]!;
        const t = closestT(x, y, a.x, a.y, b.x, b.y);
        const d = Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y) - r.width / 2;
        if (d < best) best = d;
      }
    }
    return best;
  }

  nearestRoad(x: number, y: number, radius = 40 * M, pred?: (r: Road) => boolean): { road: Road; dist: number; x: number; y: number; angle: number } | null {
    const list = this.roadGrid.queryRadius(x, y, radius, (this.tmpR.length = 0, this.tmpR));
    let best: { road: Road; dist: number; x: number; y: number; angle: number } | null = null;
    for (const r of list) {
      if (pred && !pred(r)) continue;
      const pts = r.pts;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!,
          b = pts[i + 1]!;
        const t = closestT(x, y, a.x, a.y, b.x, b.y);
        const px = a.x + (b.x - a.x) * t,
          py = a.y + (b.y - a.y) * t;
        const d = Math.hypot(px - x, py - y);
        if (d <= radius && (!best || d < best.dist)) best = { road: r, dist: d, x: px, y: py, angle: Math.atan2(b.y - a.y, b.x - a.x) };
      }
    }
    return best;
  }

  streetNameAt(x: number, y: number): string {
    const hit = this.nearestRoad(x, y, 45 * M, (r) => r.name !== '' && !r.foot);
    return hit ? hit.road.name : '';
  }

  groundAt(x: number, y: number): GroundKind {
    if (this.roadClearance(x, y, 12 * M, (r) => !r.foot) < 0) return 'road';
    let best: LandArea | null = null;
    for (const a of this.areaGrid.query(x, y, x, y)) {
      if (x < a.bbox.minX || x > a.bbox.maxX || y < a.bbox.minY || y > a.bbox.maxY) continue;
      // the higher rank wins, of one rank the smaller area (the detail inside the zone): the same whatever order they came in
      if (best && (a.rank < best.rank || (a.rank === best.rank && (a.area > best.area || (a.area === best.area && a.id < best.id))))) continue;
      if (pointInPolygon(x, y, a.pts)) best = a;
    }
    return best ? best.kind : 'ground';
  }

  roadsAtNode(id: number): { road: Road; i: number }[] {
    return this.nodeRoads.get(id) ?? [];
  }

  // --------------------------------------------------------------- landmarks
  /**
   * Find a named place. `name` may list alternatives separated by `|` (OSM names
   * get edited; the first alternative that exists wins).
   */
  /**
   * The neighbourhood a point lies in, as a local would name it: the real one whose
   * borders hold it (`world/Districts.ts`); outside every mapped one, null inside the
   * home district (its name is the game's own), else the nearest mapped suburb or quarter.
   */
  districtAt(x: number, y: number): string | null {
    const real = districts().at(x, y);
    if (real) return real.name;
    if (inHomeArea(x, y)) return null;
    this.districts ??= this.landmarks.filter((l) => DISTRICT_PLACES.has(l.kind));
    let best: { name: string } | null = null,
      bestD = Infinity;
    for (const l of this.districts) {
      const d = (l.x - x) ** 2 + (l.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    return best?.name ?? null;
  }
  private districts: { name: string; x: number; y: number }[] | undefined;
  private byId: Map<number, Landmark> | undefined;

  /**
   * Builds now what a world builds the first time it is asked (the road graphs' grids,
   * the places by id, the neighbourhoods): on a city each takes a moment, so the game
   * server does it before anyone plays, never in a step.
   */
  warm(): void {
    this.nav.warm();
    this.pedNav.warm();
    void this.decks;
    this.byId ??= new Map(this.landmarks.map((l) => [l.id, l]));
    this.districts ??= this.landmarks.filter((l) => DISTRICT_PLACES.has(l.kind));
  }

  /** `street`: only a place whose mapped address is on that street (two branches of one chain); `id`: that one. */
  findLandmark(name: string, street?: string, id?: number): Landmark | null {
    if (this.partial) this.asks++;
    if (id !== undefined) {
      this.byId ??= new Map(this.landmarks.map((l) => [l.id, l]));
      const lm = this.byId.get(id);
      if (lm && lm.name === name) return lm;
    }
    const st = street?.toLowerCase();
    for (const alt of name.split('|')) {
      const q = alt.trim().toLowerCase();
      if (!q) continue;
      let best: Landmark | null = null,
        bestScore = -1;
      for (const lm of this.landmarks) {
        const n = lm.name.toLowerCase();
        if (!n.includes(q)) continue;
        if (st && !(lm.street ?? '').toLowerCase().includes(st)) continue;
        // the story's district before the rest of the city, whatever else; then exact matches in the
        // home district (block numbers repeat across Sofia), outdoor, in bounds
        const score =
          (inDistrict(lm.x, lm.y) ? 20 : 0) +
          (n === q ? 4 : 0) + (inHomeArea(lm.x, lm.y) ? 3 : 0) + (lm.indoor ? 0 : 2) + (this.inBounds(lm.x, lm.y) ? 1 : 0) + (lm.kind === 'building' ? 0.5 : 0);
        // of equals, the one nearest the home district: never the order the map happened to list them in
        if (score > bestScore || (score === bestScore && best && homeDist(lm) < homeDist(best))) {
          best = lm;
          bestScore = score;
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Curated list for the tactical map: outdoor named places and named buildings. */
  mapLandmarks(): Landmark[] {
    const seen = new Set<string>();
    return this.landmarks.filter((lm) => {
      if (lm.indoor || !this.inBounds(lm.x, lm.y) || seen.has(lm.name)) return false;
      seen.add(lm.name);
      return true;
    });
  }

  // ----------------------------------------------------------------- anchors
  /** `keep` = false: a spot only being tried, not remembered. */
  resolveAnchor(spec: AnchorSpec, keep = true): ResolvedAnchor {
    if (this.partial) this.asks++;
    return this.anchors.resolve(spec, keep);
  }

  /** Raw position of an anchor before snapping; null when its named place is not on this map. */
  locate(spec: AnchorSpec): { p: Vec2; label: string } | null {
    return this.anchors.locate(spec);
  }

  pushOutOfBuildings(x: number, y: number, r: number): Vec2 {
    const c: Contact = { nx: 0, ny: 0, depth: 0, building: null };
    for (let i = 0; i < 8 && this.circleVsBuildings(x, y, r, c); i++) {
      x += c.nx * (c.depth + 0.5);
      y += c.ny * (c.depth + 0.5);
    }
    return { x, y };
  }

  /** A car's place near (x, y): pulled off the tarmac of the nearest street, parallel to it. */
  parkNear(x: number, y: number): ResolvedAnchor {
    if (this.partial) this.asks++;
    return this.anchors.snap(this.clampToBounds({ x, y }, 10 * M), 'park', '');
  }

  /** A walkable spot near (x, y): on a pavement, clear of walls. */
  findSafeSpawn(x: number, y: number): ResolvedAnchor {
    return this.anchors.snap(this.clampToBounds({ x, y }, 10 * M), 'curb', '');
  }

}
