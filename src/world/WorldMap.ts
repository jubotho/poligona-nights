import { inHomeArea } from './GeoProjection';
import { clamp, closestT, M, pointInPolygon, segmentIntersectT } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { Anchors } from './Anchors';
import type { ImageryManifest } from './Imagery';
import { NavGraph } from './NavGraph';
import type { NavEdge } from './NavGraph';
import type { AreaKind, Building, LandArea, Landmark, ParsedMap, Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';
import { buildParking, stitchRoadIslands } from './WorldDressing';
import { buildPhotoParking } from './PhotoParking';
import { buildStreetLamps } from './StreetLamps';
import type { StreetLamp } from './StreetLamps';

/** OSM `place` values that name a part of town. */
const DISTRICT_PLACES = new Set(['suburb', 'quarter', 'neighbourhood']);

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
) & {
  /**
   * road = on the carriageway, curb = on the pavement, park = parked beside the carriageway
   * and parallel to it, yard = hidden service road, lane = in the lane of the nearest
   * carriageway whatever its class (a boulevard too), facing the way it drives, none = as is.
   */
  snap?: 'road' | 'curb' | 'park' | 'yard' | 'lane' | 'none';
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

/** Optional real-world extras baked next to the street data. */
export interface WorldExtras {
  /** Aerial imagery manifest (the renderers stream the tiles). */
  imagery?: ImageryManifest | null;
  /** Parked cars detected in the imagery: where the game parks its own (either way round). */
  photoCars?: { x: number; y: number; angle: number }[];
  /** The place the player calls home, shown on the maps. */
  home?: { x: number; y: number; label: string } | null;
  /** Tree crowns detected in the imagery. */
  crowns?: Crown[];
}

const BUILDING_CELL = 30 * M;

export class WorldMap {
  readonly bounds: AABB;
  readonly extent: AABB;
  readonly roads: Road[];
  readonly buildings: Building[];
  readonly areas: LandArea[];
  readonly landmarks: Landmark[];
  readonly busStops: Landmark[];
  readonly source: MapSource;

  readonly buildingGrid = new SpatialHashGrid<Building>(BUILDING_CELL);
  readonly roadGrid = new SpatialHashGrid<Road>(BUILDING_CELL);
  readonly areaGrid = new SpatialHashGrid<LandArea>(BUILDING_CELL * 2);
  /** Tree crowns from the aerial photos (none without them): the 3D view keeps them off the ground. */
  readonly crowns: Crown[];
  readonly crownGrid = new SpatialHashGrid<Crown>(BUILDING_CELL);

  /** Drivable graph (traffic, police, GPS). */
  readonly nav: NavGraph;
  /** Walkable graph (footways + streets with pavements). */
  readonly pedNav: NavGraph;

  readonly parkingSpots: ParkingSpot[] = [];
  /** Aerial imagery of this map, when it has been baked. */
  readonly imagery: ImageryManifest | null;
  readonly home: { x: number; y: number; label: string } | null;

  /** Every road touching each OSM node, with the index of the node along it. */
  readonly nodeRoads = new Map<number, { road: Road; i: number }[]>();
  private readonly anchors = new Anchors(this);
  private lamps: StreetLamp[] | null = null;
  private tmpB: Building[] = [];
  private tmpR: Road[] = [];

  /** Street lamps along the roads (laid out the first time they are asked for). */
  get streetLamps(): StreetLamp[] {
    return (this.lamps ??= buildStreetLamps(
      this.roads,
      (x, y) => this.isInsideBuilding(x, y),
      (x, y) => this.roadClearance(x, y, 30 * M, (r) => r.drivable),
    ));
  }

  constructor(parsed: ParsedMap, source: MapSource = 'baked', extras: WorldExtras = {}) {
    this.imagery = extras.imagery ?? null;
    this.home = extras.home ?? null;
    this.crowns = extras.crowns ?? [];
    for (const c of this.crowns) this.crownGrid.insert(c, c.x - c.r * M, c.y - c.r * M, c.x + c.r * M, c.y + c.r * M);
    this.bounds = parsed.bounds;
    this.extent = parsed.extent;
    this.roads = parsed.roads;
    this.buildings = parsed.buildings;
    this.areas = parsed.areas;
    this.landmarks = parsed.landmarks;
    this.busStops = parsed.busStops;
    this.source = source;

    for (const b of this.buildings) this.buildingGrid.insert(b, b.bbox.minX, b.bbox.minY, b.bbox.maxX, b.bbox.maxY);
    stitchRoadIslands(this);
    for (const r of this.roads) {
      const h = r.width / 2;
      this.roadGrid.insert(r, r.bbox.minX - h, r.bbox.minY - h, r.bbox.maxX + h, r.bbox.maxY + h);
      r.nodeIds.forEach((id, i) => {
        let list = this.nodeRoads.get(id);
        if (!list) this.nodeRoads.set(id, (list = []));
        list.push({ road: r, i });
      });
    }
    for (const a of this.areas) this.areaGrid.insert(a, a.bbox.minX, a.bbox.minY, a.bbox.maxX, a.bbox.maxY);
    for (const lm of this.landmarks) lm.indoor = lm.kind !== 'building' && lm.kind !== 'block' && this.isInsideBuilding(lm.x, lm.y);

    const blocked = (e: NavEdge): boolean => this.segmentBlocked(e.from.x, e.from.y, e.to.x, e.to.y);
    const isExit = (n: { x: number; y: number }): boolean => !this.inBounds(n.x, n.y, -4 * M);
    this.nav = NavGraph.fromRoads(this.roads, (r) => (r as Road).drivable);
    this.nav.removeEdges(blocked);
    this.nav.finalize(isExit);
    this.pedNav = NavGraph.fromRoads(this.roads, (r) => {
      const road = r as Road;
      if (road.construction) return false;
      return road.foot || (road.drivable && road.cls !== 'trunk' && road.cls !== 'primary' && road.cls !== 'link');
    });
    this.pedNav.removeEdges(blocked);
    this.pedNav.finalize(isExit);

    if (extras.photoCars?.length) buildPhotoParking(this, extras.photoCars);
    else buildParking(this);
  }

  get stats(): Record<string, number | string> {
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

  /** Deepest penetration of a circle into solid buildings. Normal points out of the wall. */
  circleVsBuildings(x: number, y: number, r: number, out: Contact): boolean {
    const list = this.buildingGrid.query(x - r, y - r, x + r, y + r, (this.tmpB.length = 0, this.tmpB));
    let found = false;
    out.depth = 0;
    for (const b of list) {
      if (b.canopy) continue;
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
      if ((!best || a.rank >= best.rank) && pointInPolygon(x, y, a.pts)) best = a;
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
   * The neighbourhood a point lies in, as a local would name it: null inside the home
   * district (its name is the game's own), else the nearest mapped suburb or quarter.
   */
  districtAt(x: number, y: number): string | null {
    if (inHomeArea(x, y)) return null;
    this.districts ??= this.landmarks.filter((l) => DISTRICT_PLACES.has(l.kind));
    let best: Landmark | null = null,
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
  private districts: Landmark[] | undefined;
  private byId: Map<number, Landmark> | undefined;

  /** `street`: only a place whose mapped address is on that street (two branches of one chain); `id`: that one. */
  findLandmark(name: string, street?: string, id?: number): Landmark | null {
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
        // prefer exact matches in the home district (block numbers repeat across Sofia), outdoor, in bounds
        const score =
          (n === q ? 4 : 0) + (inHomeArea(lm.x, lm.y) ? 3 : 0) + (lm.indoor ? 0 : 2) + (this.inBounds(lm.x, lm.y) ? 1 : 0) + (lm.kind === 'building' ? 0.5 : 0);
        if (score > bestScore) {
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

  /** A walkable spot near (x, y): on a pavement, clear of walls. */
  findSafeSpawn(x: number, y: number): ResolvedAnchor {
    return this.anchors.snap(this.clampToBounds({ x, y }, 10 * M), 'curb', '');
  }

}
