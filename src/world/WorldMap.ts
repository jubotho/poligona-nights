import {
  M, Rng, bboxOf, clamp, closestT, dist, hash32, hashStr, pointInPolygon, segmentIntersectT,
} from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import type { ImageryManifest } from './Imagery';
import { NavGraph } from './NavGraph';
import type { NavEdge } from './NavGraph';
import type { AreaKind, Building, LandArea, Landmark, ParsedMap, Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';

export type MapSource = 'baked' | 'overpass' | 'procedural';

/**
 * A place in the world described by *what it is* rather than raw coordinates.
 * Quests, payphones and spawn points use these so content stays valid for any map.
 */
export type AnchorSpec = (
  | { kind: 'landmark'; name: string }
  | { kind: 'road'; name: string; t?: number }
  | { kind: 'junction'; a: string; b: string }
  | { kind: 'rel'; u: number; v: number }
  | { kind: 'near'; of: AnchorSpec; dist: number; bearing?: number }
) & {
  /**
   * road = on the carriageway, curb = on the pavement, park = parked beside the carriageway
   * and parallel to it, yard = hidden service road, none = as is.
   */
  snap?: 'road' | 'curb' | 'park' | 'yard' | 'none';
  fallback?: AnchorSpec;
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

export interface Crosswalk { x: number; y: number; angle: number; width: number; depth: number }
export interface StopLine { x: number; y: number; angle: number; width: number; offset: number }
export interface Lamp { x: number; y: number; hx: number; hy: number; seed: number }
export interface Tree { x: number; y: number; r: number; variant: number; height: number }
export interface ParkingSpot { x: number; y: number; angle: number; area: number; used: boolean }
export interface Junction { x: number; y: number; radius: number }

export type GroundKind = 'road' | 'ground' | AreaKind;

/** A street name painted on the carriageway. `size` is the letter height in world px. */
export interface StreetLabel { x: number; y: number; angle: number; text: string; size: number }

/** Optional real-world extras baked next to the street data. */
export interface WorldExtras {
  /** Aerial imagery manifest (the renderers stream the tiles). */
  imagery?: ImageryManifest | null;
  /** Tree crowns detected in the imagery: world position and crown radius in metres. */
  canopy?: { x: number; y: number; r: number }[];
  /** OSM ids of streets the imagery shows to be dirt tracks. */
  unpaved?: number[];
  /** The place the player calls home, shown on the maps. */
  home?: { x: number; y: number; label: string } | null;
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
  readonly treeGrid = new SpatialHashGrid<Tree>(BUILDING_CELL);
  readonly lampGrid = new SpatialHashGrid<Lamp>(BUILDING_CELL);

  /** Drivable graph (traffic, police, GPS). */
  readonly nav: NavGraph;
  /** Walkable graph (footways + streets with pavements). */
  readonly pedNav: NavGraph;

  readonly crosswalks: Crosswalk[] = [];
  readonly stopLines: StopLine[] = [];
  readonly lamps: Lamp[] = [];
  readonly trees: Tree[] = [];
  readonly parkingSpots: ParkingSpot[] = [];
  readonly streetLabels: StreetLabel[] = [];
  /** Aerial imagery of this map, when it has been baked. */
  readonly imagery: ImageryManifest | null;
  readonly home: { x: number; y: number; label: string } | null;
  /** Road nodes where three or more street ends meet (lane paint stops there). */
  readonly junctions = new Map<number, Junction>();

  private nodeRoads = new Map<number, { road: Road; i: number }[]>();
  private anchorCache = new Map<string, ResolvedAnchor>();
  private tmpB: Building[] = [];
  private tmpR: Road[] = [];

  constructor(parsed: ParsedMap, source: MapSource = 'baked', extras: WorldExtras = {}) {
    this.imagery = extras.imagery ?? null;
    this.home = extras.home ?? null;
    this.bounds = parsed.bounds;
    this.extent = parsed.extent;
    this.roads = parsed.roads;
    this.buildings = parsed.buildings;
    this.areas = parsed.areas;
    this.landmarks = parsed.landmarks;
    this.busStops = parsed.busStops;
    this.source = source;
    if (extras.unpaved && extras.unpaved.length > 0) {
      const ids = new Set(extras.unpaved);
      for (const r of this.roads) if (ids.has(r.osmId)) r.unpaved = true;
    }

    for (const b of this.buildings) this.buildingGrid.insert(b, b.bbox.minX, b.bbox.minY, b.bbox.maxX, b.bbox.maxY);
    this.stitchRoadIslands();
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

    this.buildJunctions();
    this.buildCrossings(parsed);
    this.buildParking();
    this.buildLamps();
    this.buildTrees(parsed.trees, extras.canopy);
    this.buildStreetLabels();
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
      trees: this.trees.length,
      lamps: this.lamps.length,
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

  private segmentBlocked(ax: number, ay: number, bx: number, by: number): boolean {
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
  findLandmark(name: string): Landmark | null {
    for (const alt of name.split('|')) {
      const q = alt.trim().toLowerCase();
      if (!q) continue;
      let best: Landmark | null = null,
        bestScore = -1;
      for (const lm of this.landmarks) {
        const n = lm.name.toLowerCase();
        if (!n.includes(q)) continue;
        // prefer exact, outdoor, in-bounds matches
        const score = (n === q ? 4 : 0) + (lm.indoor ? 0 : 2) + (this.inBounds(lm.x, lm.y) ? 1 : 0) + (lm.kind === 'building' ? 0.5 : 0);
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
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor {
    const key = JSON.stringify(spec);
    const cached = this.anchorCache.get(key);
    if (cached) return cached;
    const raw = this.locate(spec);
    let res: ResolvedAnchor;
    if (!raw) {
      res = spec.fallback ? this.resolveAnchor(spec.fallback) : this.snap({ x: 0, y: 0 }, spec.snap ?? 'road', '');
    } else {
      res = this.snap(this.clampToBounds(raw.p, 10 * M), spec.snap ?? 'road', raw.label);
    }
    this.anchorCache.set(key, res);
    return res;
  }

  /** Raw position of an anchor before snapping; null when its named place is not on this map. */
  locate(spec: AnchorSpec): { p: Vec2; label: string } | null {
    switch (spec.kind) {
      case 'landmark': {
        const lm = this.findLandmark(spec.name);
        return lm ? { p: { x: lm.x, y: lm.y }, label: lm.name } : null;
      }
      case 'road': {
        const q = spec.name.toLowerCase();
        const pts: Vec2[] = [];
        let label = '';
        for (const r of this.roads) {
          if (!r.drivable || !r.name.toLowerCase().includes(q)) continue;
          label = r.name;
          for (let i = 0; i + 1 < r.pts.length; i++) {
            const m = { x: (r.pts[i]!.x + r.pts[i + 1]!.x) / 2, y: (r.pts[i]!.y + r.pts[i + 1]!.y) / 2 };
            if (this.inBounds(m.x, m.y, 12 * M)) pts.push(m);
          }
        }
        if (pts.length === 0) return null;
        const bb = bboxOf(pts);
        const alongX = bb.maxX - bb.minX >= bb.maxY - bb.minY;
        pts.sort((a, b) => (alongX ? a.x - b.x : a.y - b.y));
        return { p: pts[Math.round(clamp(spec.t ?? 0.5, 0, 1) * (pts.length - 1))]!, label };
      }
      case 'junction': {
        const qa = spec.a.toLowerCase(),
          qb = spec.b.toLowerCase();
        const ids = new Map<number, Vec2>();
        for (const r of this.roads) {
          if (r.drivable && r.name.toLowerCase().includes(qa)) r.nodeIds.forEach((id, i) => ids.set(id, r.pts[i]!));
        }
        let best: Vec2 | null = null,
          label = '';
        for (const r of this.roads) {
          if (!r.drivable || !r.name.toLowerCase().includes(qb)) continue;
          for (const id of r.nodeIds) {
            const p = ids.get(id);
            if (p && this.inBounds(p.x, p.y) && (!best || Math.hypot(p.x, p.y) < Math.hypot(best.x, best.y))) {
              best = p;
              label = r.name;
            }
          }
        }
        return best ? { p: best, label } : null;
      }
      case 'rel': {
        const b = this.bounds;
        return { p: { x: b.minX + (b.maxX - b.minX) * spec.u, y: b.minY + (b.maxY - b.minY) * spec.v }, label: '' };
      }
      case 'near': {
        const base = this.resolveAnchor(spec.of);
        // deterministic bearing when none is given, so the place is stable between sessions
        const bearing = spec.bearing !== undefined ? (spec.bearing * Math.PI) / 180 : ((hashStr(JSON.stringify(spec.of)) % 360) * Math.PI) / 180;
        return { p: { x: base.x + Math.sin(bearing) * spec.dist * M, y: base.y - Math.cos(bearing) * spec.dist * M }, label: base.label };
      }
    }
  }

  private snap(p: Vec2, mode: NonNullable<AnchorSpec['snap']>, label: string): ResolvedAnchor {
    const name = (x: number, y: number): string => label || this.streetNameAt(x, y) || 'Poligona';
    if (mode === 'none') {
      const q = this.pushOutOfBuildings(p.x, p.y, 1.2 * M);
      return { x: q.x, y: q.y, angle: 0, label: name(q.x, q.y) };
    }
    const inPlay = (e: NavEdge): boolean => this.inBounds((e.from.x + e.to.x) / 2, (e.from.y + e.to.y) / 2, 6 * M);
    let hit =
      mode === 'yard'
        ? this.nav.nearestEdge(p.x, p.y, 260 * M, (e) => inPlay(e) && e.road.cls === 'service' && e.from.core && e.to.core)
        : null;
    if (!hit) {
      hit = this.nav.nearestEdge(p.x, p.y, 2000 * M, (e) =>
        inPlay(e) && e.from.core && e.to.core && (mode === 'yard' || (e.road.cls !== 'trunk' && e.road.cls !== 'link' && e.road.cls !== 'track')));
    }
    if (!hit) hit = this.nav.nearestEdge(p.x, p.y, 4000 * M);
    if (!hit) return { x: p.x, y: p.y, angle: 0, label: name(p.x, p.y) };
    const e = hit.edge;
    const angle = Math.atan2(e.dirY, e.dirX);
    const rx = -e.dirY,
      ry = e.dirX;
    if (mode === 'curb') {
      // stand on the pavement, on the side the requested point is on
      const side = (p.x - hit.x) * rx + (p.y - hit.y) * ry >= 0 ? 1 : -1;
      for (const s of [side, -side]) {
        const off = e.road.width / 2 + 1.5 * M;
        const cx = hit.x + rx * off * s,
          cy = hit.y + ry * off * s;
        if (!this.isInsideBuilding(cx, cy) && this.roadClearance(cx, cy, 10 * M, (r) => r.drivable) > 0.3 * M) {
          return { x: cx, y: cy, angle: Math.atan2(-ry * s, -rx * s), label: name(cx, cy) };
        }
      }
    }
    if (mode === 'park') {
      // pulled off the tarmac the way people park on streets without marked bays: on the side
      // the requested point is on, facing the way traffic on that side drives
      const side = (p.x - hit.x) * rx + (p.y - hit.y) * ry >= 0 ? 1 : -1;
      for (const s of [side, -side]) {
        const off = e.road.width / 2 + 1.25 * M;
        const cx = hit.x + rx * off * s,
          cy = hit.y + ry * off * s;
        // both ends of the car clear of walls and of every other carriageway
        const clear = [-2.3 * M, 0, 2.3 * M].every((along) => {
          const x = cx + e.dirX * along,
            y = cy + e.dirY * along;
          return !this.circleVsBuildings(x, y, 1.3 * M, { nx: 0, ny: 0, depth: 0, building: null }) && this.roadClearance(x, y, 10 * M, (r) => r.drivable) > 0.95 * M;
        });
        if (clear) return { x: cx, y: cy, angle: s > 0 ? angle : angle + Math.PI, label: name(cx, cy) };
      }
    }
    // on the carriageway: right-hand lane for two-way streets
    const off = e.road.oneway || e.road.cls === 'service' ? 0 : e.road.laneWidth * 0.5;
    return { x: hit.x + rx * off, y: hit.y + ry * off, angle, label: name(hit.x, hit.y) };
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
    return this.snap(this.clampToBounds({ x, y }, 10 * M), 'curb', '');
  }

  // -------------------------------------------------------- derived features
  /**
   * Parts of the street network only connect outside the baked area, which would leave
   * drivable islands. Bridge each island to the main network with a short service lane
   * wherever a road end comes within a few metres of it and no wall is in the way.
   */
  private stitchRoadIslands(): void {
    let synthetic = -5_000_000;
    for (let round = 0; round < 6; round++) {
      const g = NavGraph.fromRoads(this.roads, (r) => (r as Road).drivable);
      const cands: { id: number; x: number; y: number; comp: number; hit: NonNullable<ReturnType<NavGraph['nearestEdge']>> }[] = [];
      for (const n of g.nodes) {
        if (n.comp === g.mainComp || !this.inExtent(n.x, n.y)) continue;
        const hit = g.nearestEdge(n.x, n.y, 45 * M, (e) => e.from.comp === g.mainComp);
        if (hit && !this.segmentBlocked(n.x, n.y, hit.x, hit.y)) cands.push({ id: n.id, x: n.x, y: n.y, comp: n.comp, hit });
      }
      if (cands.length === 0) return;
      cands.sort((a, b) => a.hit.dist - b.hit.dist);
      const chosen: typeof cands = [];
      for (const c of cands) {
        // a couple of links per island, spread out so one blocked lane does not cut it off
        const sameComp = chosen.filter((o) => o.comp === c.comp);
        if (sameComp.length < 3 && sameComp.every((o) => dist(o.x, o.y, c.x, c.y) > 60 * M)) chosen.push(c);
      }
      for (const c of chosen) {
        const e = c.hit.edge;
        const road = e.road as Road;
        let targetId: number;
        let target: Vec2;
        if (c.hit.t * e.length < 1.5 * M) {
          targetId = e.from.id;
          target = { x: e.from.x, y: e.from.y };
        } else if ((1 - c.hit.t) * e.length < 1.5 * M) {
          targetId = e.to.id;
          target = { x: e.to.x, y: e.to.y };
        } else {
          targetId = synthetic--;
          target = { x: c.hit.x, y: c.hit.y };
          for (let i = 0; i + 1 < road.nodeIds.length; i++) {
            const a = road.nodeIds[i],
              b = road.nodeIds[i + 1];
            if ((a === e.from.id && b === e.to.id) || (a === e.to.id && b === e.from.id)) {
              road.pts.splice(i + 1, 0, target);
              road.nodeIds.splice(i + 1, 0, targetId);
              break;
            }
          }
        }
        const pts = [{ x: c.x, y: c.y }, target];
        this.roads.push({
          id: this.roads.length, osmId: synthetic--, highway: 'service', cls: 'service', name: '', pts,
          nodeIds: [c.id, targetId], oneway: false, lanes: 2, laneWidth: 2.6 * M, width: 5.6 * M, drivable: true,
          traffic: false, foot: false, construction: false, unpaved: false, bridge: false, service: 'connector', speed: 6 * M, rank: 3,
          length: dist(c.x, c.y, target.x, target.y), bbox: bboxOf(pts),
        });
      }
    }
  }

  private buildJunctions(): void {
    for (const [id, list] of this.nodeRoads) {
      let ends = 0,
        maxW = 0;
      let p: Vec2 | null = null;
      for (const { road, i } of list) {
        if (!road.drivable || road.rank < 4 || road.construction) continue;
        ends += i === 0 || i === road.pts.length - 1 ? 1 : 2;
        maxW = Math.max(maxW, road.width);
        p = road.pts[i]!;
      }
      if (p && ends >= 3) this.junctions.set(id, { x: p.x, y: p.y, radius: maxW / 2 + 1.6 * M });
    }
  }

  private buildCrossings(parsed: ParsedMap): void {
    const major = (r: Road): boolean => r.drivable && r.rank >= 4 && !r.construction;
    const locate = (f: { id: number; x: number; y: number }): { road: Road; angle: number; x: number; y: number } | null => {
      for (const { road, i } of this.roadsAtNode(f.id)) {
        if (!major(road)) continue;
        const a = road.pts[Math.max(0, i - 1)]!,
          b = road.pts[Math.min(road.pts.length - 1, i + 1)]!;
        return { road, angle: Math.atan2(b.y - a.y, b.x - a.x), x: f.x, y: f.y };
      }
      const hit = this.nearestRoad(f.x, f.y, 5 * M, major);
      return hit ? { road: hit.road, angle: hit.angle, x: hit.x, y: hit.y } : null;
    };
    for (const c of parsed.crossings) {
      const hit = locate(c);
      if (hit) this.crosswalks.push({ x: hit.x, y: hit.y, angle: hit.angle, width: hit.road.width, depth: 3.4 * M });
    }
    for (const s of parsed.signals) {
      const hit = locate(s);
      if (!hit) continue;
      const r = hit.road;
      if (r.oneway) this.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle, width: r.width - 0.6 * M, offset: 0 });
      else {
        const half = r.width / 2 - 0.3 * M;
        this.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle, width: half, offset: half / 2 });
        this.stopLines.push({ x: hit.x, y: hit.y, angle: hit.angle + Math.PI, width: half, offset: half / 2 });
      }
    }
  }

  private buildParking(): void {
    const bayW = 2.6 * M,
      bayL = 5.0 * M,
      aisle = 6.2 * M;
    for (const area of this.areas) {
      if (area.kind !== 'parking' || area.area < 120 || area.area > 40000) continue;
      const pts = area.pts;
      // align rows with the longest boundary edge
      let ang = 0,
        longest = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!,
          b = pts[(i + 1) % pts.length]!;
        const l = dist(a.x, a.y, b.x, b.y);
        if (l > longest) {
          longest = l;
          ang = Math.atan2(b.y - a.y, b.x - a.x);
        }
      }
      const c = Math.cos(ang),
        s = Math.sin(ang);
      const local = pts.map((p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }));
      const bb = bboxOf(local);
      const rng = new Rng(hash32(area.id + 31));
      let row = 0;
      for (let ly = bb.minY + bayL / 2 + 0.4 * M; ly < bb.maxY - bayL / 2; row++) {
        for (let lx = bb.minX + bayW / 2 + 0.4 * M; lx < bb.maxX - bayW / 2; lx += bayW) {
          const x = lx * c - ly * s,
            y = lx * s + ly * c;
          let ok = true;
          for (const [ox, oy] of [[0, 0], [0, bayL * 0.45], [0, -bayL * 0.45], [bayW * 0.4, 0], [-bayW * 0.4, 0]] as const) {
            const wx = x + ox * c - oy * s,
              wy = y + ox * s + oy * c;
            if (!pointInPolygon(wx, wy, pts) || this.isInsideBuilding(wx, wy)) {
              ok = false;
              break;
            }
          }
          // clear of parking aisles, and well back from real streets so no bumper pokes into a lane
          if (!ok || this.roadClearance(x, y, 12 * M, (r) => !r.foot) < 1.7 * M) continue;
          if (this.roadClearance(x, y, 14 * M, (r) => r.drivable && r.rank >= 4) < 3.4 * M) continue;
          this.parkingSpots.push({ x, y, angle: ang + Math.PI / 2 + (rng.chance(0.5) ? Math.PI : 0), area: area.id, used: false });
        }
        // two rows nose to nose, then a driving aisle
        ly += row % 2 === 0 ? bayL : bayL + aisle;
      }
    }
  }

  private buildLamps(): void {
    const spacing = 34 * M;
    for (const r of this.roads) {
      if (!r.drivable || r.rank < 5 || r.construction) continue;
      const rng = new Rng(hash32(r.osmId + 101));
      let next = rng.range(4, 20) * M;
      let acc = 0,
        side = rng.chance(0.5) ? 1 : -1;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i]!,
          b = r.pts[i + 1]!;
        const l = dist(a.x, a.y, b.x, b.y);
        if (l < 1) continue;
        const dx = (b.x - a.x) / l,
          dy = (b.y - a.y) / l;
        while (next <= acc + l) {
          const d = next - acc;
          const s = r.oneway ? 1 : side;
          const off = r.width / 2 + 1.0 * M;
          const x = a.x + dx * d - dy * off * s,
            y = a.y + dy * d + dx * off * s;
          next += spacing;
          side = -side;
          if (!this.inExtent(x, y) || this.isInsideBuilding(x, y)) continue;
          if (this.roadClearance(x, y, 12 * M, (o) => o.drivable && o !== r) < 0.4 * M) continue;
          const lamp: Lamp = { x, y, hx: x + dy * 2.0 * M * s, hy: y - dx * 2.0 * M * s, seed: hash32(this.lamps.length + 5) };
          this.lamps.push(lamp);
          this.lampGrid.insert(lamp, x, y, x, y);
        }
        acc += l;
      }
    }
  }

  private inExtent(x: number, y: number): boolean {
    const e = this.extent;
    return x >= e.minX && x <= e.maxX && y >= e.minY && y <= e.maxY;
  }

  private buildTrees(osmTrees: Vec2[], canopy?: { x: number; y: number; r: number }[]): void {
    const c: Contact = { nx: 0, ny: 0, depth: 0, building: null };
    const add = (x: number, y: number, rng: Rng, big: number, crown = 0): boolean => {
      if (!this.inExtent(x, y)) return false;
      if (this.circleVsBuildings(x, y, 2.4 * M, c)) return false;
      if (this.roadClearance(x, y, 12 * M) < 1.3 * M) return false;
      const r = crown > 0 ? crown * M : rng.range(2.1, 3.4) * big * M;
      for (const o of this.treeGrid.queryRadius(x, y, r * 1.2)) if (dist(o.x, o.y, x, y) < (o.r + r) * 0.62) return false;
      const tree: Tree = { x, y, r, variant: rng.int(0, 3), height: crown > 0 ? 4.5 + crown * 1.5 + rng.range(0, 2) : rng.range(6, 11) * big };
      this.trees.push(tree);
      this.treeGrid.insert(tree, x - r, y - r, x + r, y + r);
      return true;
    };
    const treeRng = new Rng(4242);
    for (const t of osmTrees) add(t.x, t.y, treeRng, 1);
    if (canopy && canopy.length > 0) {
      // real crowns from the aerial photos: trees stand where they really stand.
      // Only woods still get a scatter, because the photos were taken before the leaves came out.
      for (const t of canopy) add(t.x, t.y, treeRng, 1, clamp(t.r, 1.8, 6.5));
      for (const area of this.areas) {
        if (area.kind !== 'scrub' && area.kind !== 'park') continue;
        const rng = new Rng(hash32(area.id * 13 + 7));
        const want = Math.min(260, Math.max(1, Math.round(area.area / 85)));
        const bb = area.bbox;
        for (let placed = 0, tries = 0; placed < want && tries < want * 6; tries++) {
          const x = rng.range(bb.minX, bb.maxX),
            y = rng.range(bb.minY, bb.maxY);
          if (pointInPolygon(x, y, area.pts) && add(x, y, rng, area.kind === 'scrub' ? 0.8 : 1)) placed++;
        }
      }
      return;
    }
    const density: Partial<Record<AreaKind, number>> = { park: 95, grass: 150, scrub: 60, residential: 520, playground: 260 };
    for (const area of this.areas) {
      const per = density[area.kind];
      if (!per) continue;
      const rng = new Rng(hash32(area.id * 13 + 7));
      const want = Math.min(area.kind === 'residential' ? 70 : 46, Math.max(1, Math.round(area.area / per)));
      const bb = area.bbox;
      for (let placed = 0, tries = 0; placed < want && tries < want * 7; tries++) {
        const x = rng.range(bb.minX, bb.maxX),
          y = rng.range(bb.minY, bb.maxY);
        if (pointInPolygon(x, y, area.pts) && add(x, y, rng, area.kind === 'scrub' ? 0.72 : 1)) placed++;
      }
    }
    // street trees behind the pavement of quieter streets
    for (const r of this.roads) {
      if (!r.drivable || r.construction || (r.cls !== 'residential' && r.cls !== 'tertiary' && r.cls !== 'secondary')) continue;
      const rng = new Rng(hash32(r.osmId + 977));
      for (let d = rng.range(6, 20) * M; d < r.length; d += rng.range(15, 27) * M) {
        if (!rng.chance(0.62)) continue;
        let acc = 0;
        for (let i = 0; i + 1 < r.pts.length; i++) {
          const a = r.pts[i]!,
            b = r.pts[i + 1]!;
          const l = dist(a.x, a.y, b.x, b.y);
          if (d <= acc + l && l > 0) {
            const t = (d - acc) / l,
              s = rng.chance(0.5) ? 1 : -1;
            const off = (r.width / 2 + 4.2 * M) * s;
            add(a.x + (b.x - a.x) * t - ((b.y - a.y) / l) * off, a.y + (b.y - a.y) * t + ((b.x - a.x) / l) * off, rng, 0.9);
            break;
          }
          acc += l;
        }
      }
    }
  }
  /** Position and heading at distance `d` along a polyline. */
  private pointAlong(pts: readonly Vec2[], d: number): Vec2 {
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!,
        b = pts[i + 1]!;
      const l = dist(a.x, a.y, b.x, b.y);
      if (l > 0 && d <= acc + l) {
        const t = clamp((d - acc) / l, 0, 1);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      acc += l;
    }
    return pts[pts.length - 1]!;
  }

  /**
   * Street names painted on the tarmac, the way a map labels them: on straight
   * stretches, clear of junctions, never upside down, and not repeated too often.
   */
  private buildStreetLabels(): void {
    for (const r of this.roads) {
      if (!r.drivable || !r.name || r.rank < 4 || r.construction || r.unpaved || r.bridge) continue;
      const size = clamp(r.width * 0.3, 1.5 * M, 3.2 * M);
      const span = r.name.length * size * 0.62;
      if (r.length < span + 5 * M) continue;
      const count = Math.max(1, Math.round(r.length / (150 * M)));
      for (let k = 0; k < count; k++) {
        const d = (r.length * (k + 0.5)) / count;
        const a = this.pointAlong(r.pts, d - span / 2),
          b = this.pointAlong(r.pts, d + span / 2),
          mid = this.pointAlong(r.pts, d);
        // too bendy to carry straight text
        if (dist(a.x, a.y, b.x, b.y) < span * 0.95) continue;
        if (!this.inBounds(mid.x, mid.y, 4 * M)) continue;
        let clear = true;
        for (const j of this.junctions.values()) {
          if (dist(j.x, j.y, mid.x, mid.y) < span / 2 + j.radius) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        if (this.streetLabels.some((o) => o.text === r.name && dist(o.x, o.y, mid.x, mid.y) < 110 * M)) continue;
        let angle = Math.atan2(b.y - a.y, b.x - a.x);
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle <= -Math.PI / 2) angle += Math.PI;
        this.streetLabels.push({ x: mid.x, y: mid.y, angle, text: r.name, size });
      }
    }
  }
}
