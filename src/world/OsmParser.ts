import { M, bboxOf, centroid, dist, hash32, polylineLength, signedArea } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { MAP_BBOX, project, projectBBox } from './GeoProjection';

// ------------------------------------------------------------------ raw OSM
export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
}
export interface OsmData {
  elements: OsmElement[];
  bbox?: { south: number; west: number; north: number; east: number };
  stats?: Record<string, number>;
}

// ------------------------------------------------------------- typed output
export type RoadClass = 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'residential' | 'link' | 'service' | 'track' | 'foot';

export interface Road {
  /** Unique index inside the parsed map (ways clipped at the border are split). */
  id: number;
  osmId: number;
  highway: string;
  cls: RoadClass;
  name: string;
  pts: Vec2[];
  nodeIds: number[];
  oneway: boolean;
  /** Total lane count across both directions. */
  lanes: number;
  laneWidth: number;
  width: number;
  drivable: boolean;
  /** Ambient traffic may use this road. */
  traffic: boolean;
  foot: boolean;
  construction: boolean;
  /** Bare ground rather than tarmac (from the street data, or spotted in the aerial photos). */
  unpaved: boolean;
  bridge: boolean;
  service: string;
  /** Speed limit in px/s used by AI drivers. */
  speed: number;
  rank: number;
  length: number;
  bbox: AABB;
}

export type BuildingKind = 'residential' | 'office' | 'retail' | 'industrial' | 'civic' | 'house' | 'utility' | 'canopy' | 'generic';

export interface Building {
  id: number;
  osmId: number;
  kind: BuildingKind;
  rawKind: string;
  name: string;
  /** `addr:housenumber` as mapped ("бл. 55", "12"), or ''. Painted on the roof so blocks are recognisable. */
  houseNumber: string;
  /** Polygon without the closing duplicate, clockwise on screen. */
  pts: Vec2[];
  levels: number;
  /** Height in metres. */
  height: number;
  /** Open roof / shelter: rendered, but never collides. */
  canopy: boolean;
  bbox: AABB;
  center: Vec2;
  /** Footprint in m². */
  area: number;
  seed: number;
  /** Real facade colours, when the building has an entry in `src/data/buildings.ts`. */
  wallColor?: string;
  trimColor?: string;
  /** Roof lettering that replaces the mapped house number. */
  label?: string;
}

/** Storey height used to turn a floor count into metres. */
export function storeyHeight(kind: BuildingKind): number {
  return levelHeight(kind);
}

export type AreaKind =
  | 'grass' | 'park' | 'scrub' | 'parking' | 'residential' | 'commercial' | 'industrial'
  | 'military' | 'construction' | 'playground' | 'pitch' | 'water' | 'plaza';

export interface LandArea {
  id: number;
  kind: AreaKind;
  name: string;
  pts: Vec2[];
  bbox: AABB;
  area: number;
  rank: number;
}

export interface Landmark {
  id: number;
  name: string;
  kind: string;
  x: number;
  y: number;
  /** Set by WorldMap: the node sits inside a building footprint (mall shops etc.). */
  indoor: boolean;
}

export interface RoadNodeFeature {
  id: number;
  x: number;
  y: number;
}

const UNPAVED_SURFACES = new Set(['dirt', 'ground', 'earth', 'unpaved', 'gravel', 'compacted', 'fine_gravel', 'sand', 'mud', 'grass']);

export interface ParsedMap {
  /** Playable rectangle (projected bbox). */
  bounds: AABB;
  /** Geometry is clipped to this slightly larger rectangle. */
  extent: AABB;
  roads: Road[];
  buildings: Building[];
  areas: LandArea[];
  landmarks: Landmark[];
  crossings: RoadNodeFeature[];
  signals: RoadNodeFeature[];
  busStops: Landmark[];
  trees: Vec2[];
}

// ------------------------------------------------------------- road classes
interface RoadSpec {
  cls: RoadClass;
  laneWidth: number; // metres
  lanesOneway: number;
  lanesTwoway: number;
  speed: number; // m/s
  rank: number;
  drivable: boolean;
  traffic: boolean;
}
const R = (
  cls: RoadClass, laneWidth: number, lanesOneway: number, lanesTwoway: number, speed: number, rank: number,
  drivable = true, traffic = true,
): RoadSpec => ({ cls, laneWidth, lanesOneway, lanesTwoway, speed, rank, drivable, traffic });

/** Realistic widths by `highway` tag. Extend here to support more tags. */
export const ROAD_SPECS: Record<string, RoadSpec> = {
  motorway: R('trunk', 3.6, 3, 6, 19, 9),
  trunk: R('trunk', 3.6, 3, 6, 19, 9),
  primary: R('primary', 3.5, 2, 4, 16, 8),
  secondary: R('secondary', 3.4, 2, 2, 14, 7),
  tertiary: R('tertiary', 3.3, 1, 2, 12, 6),
  unclassified: R('residential', 3.1, 1, 2, 10, 5),
  residential: R('residential', 3.1, 1, 2, 9, 5),
  living_street: R('residential', 3.0, 1, 2, 6, 5),
  motorway_link: R('link', 3.9, 1, 2, 12, 4),
  trunk_link: R('link', 3.9, 1, 2, 12, 4),
  primary_link: R('link', 3.9, 1, 2, 11, 4),
  secondary_link: R('link', 3.9, 1, 2, 10, 4),
  tertiary_link: R('link', 3.7, 1, 2, 9, 4),
  service: R('service', 2.3, 2, 2, 6, 3, true, false),
  track: R('track', 1.7, 2, 2, 5, 2, true, false),
  pedestrian: R('foot', 2.0, 2, 2, 0, 1, false, false),
  footway: R('foot', 1.1, 2, 2, 0, 1, false, false),
  path: R('foot', 0.9, 2, 2, 0, 1, false, false),
  cycleway: R('foot', 1.0, 2, 2, 0, 1, false, false),
  steps: R('foot', 1.1, 2, 2, 0, 1, false, false),
};

const CLIP_MARGIN = 150 * M;
let syntheticNode = -1_000_000;

/** Liang–Barsky clip of a polyline against a rectangle; splits where it leaves. */
export function clipPolyline(pts: Vec2[], ids: number[], r: AABB): { pts: Vec2[]; ids: number[] }[] {
  const out: { pts: Vec2[]; ids: number[] }[] = [];
  let cur: { pts: Vec2[]; ids: number[] } | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    let t0 = 0,
      t1 = 1,
      ok = true;
    const edges: [number, number][] = [
      [-dx, a.x - r.minX],
      [dx, r.maxX - a.x],
      [-dy, a.y - r.minY],
      [dy, r.maxY - a.y],
    ];
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) ok = false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) ok = false;
          else if (t > t0) t0 = t;
        } else {
          if (t < t0) ok = false;
          else if (t < t1) t1 = t;
        }
      }
      if (!ok) break;
    }
    if (!ok) {
      cur = null;
      continue;
    }
    if (!cur || t0 > 0) {
      cur = { pts: [], ids: [] };
      out.push(cur);
      if (t0 > 0) {
        cur.pts.push({ x: a.x + dx * t0, y: a.y + dy * t0 });
        cur.ids.push(syntheticNode--);
      } else {
        cur.pts.push(a);
        cur.ids.push(ids[i]!);
      }
    }
    if (t1 < 1) {
      cur.pts.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
      cur.ids.push(syntheticNode--);
      cur = null;
    } else {
      cur.pts.push(b);
      cur.ids.push(ids[i + 1]!);
    }
  }
  return out.filter((p) => p.pts.length >= 2);
}

function classifyBuilding(tags: Record<string, string>, areaM2: number): BuildingKind {
  const b = tags.building ?? 'yes';
  if (b === 'roof' || b === 'carport') return 'canopy';
  if (/^(apartments|residential|dormitory|hotel)$/.test(b)) return 'residential';
  if (/^(house|detached|semidetached_house|terrace|bungalow|cabin|hut)$/.test(b)) return 'house';
  if (/^(office|commercial)$/.test(b)) return 'office';
  if (/^(retail|supermarket|kiosk)$/.test(b)) return 'retail';
  if (/^(industrial|warehouse|manufacture|hangar)$/.test(b)) return 'industrial';
  if (/^(school|kindergarten|university|hospital|public|civic|church|college)$/.test(b)) return 'civic';
  if (/^(service|garage|garages|shed|transformer_tower|parking)$/.test(b)) return 'utility';
  if (areaM2 < 90) return 'utility';
  if (areaM2 < 260) return 'house';
  return 'generic';
}

function defaultLevels(kind: BuildingKind, areaM2: number, seed: number): number {
  const r = (seed % 1000) / 1000;
  switch (kind) {
    case 'residential': return 3 + Math.floor(r * 5); // 3–7 panel blocks
    case 'office': return 8 + Math.floor(r * 5); // 8–12
    case 'retail': return areaM2 > 4000 ? 3 : 1 + Math.floor(r * 2);
    case 'industrial': return 1 + Math.floor(r * 2);
    case 'civic': return 2 + Math.floor(r * 2);
    case 'house': return 1 + Math.floor(r * 2);
    case 'utility': return 1;
    case 'canopy': return 1;
    default: return areaM2 > 3000 ? 2 + Math.floor(r * 2) : 2 + Math.floor(r * 4);
  }
}

function levelHeight(kind: BuildingKind): number {
  if (kind === 'industrial' || kind === 'retail') return 4.6;
  if (kind === 'canopy') return 5.2;
  if (kind === 'utility') return 2.8;
  return 3.1;
}

function classifyArea(tags: Record<string, string>): { kind: AreaKind; rank: number } | null {
  const lu = tags.landuse,
    le = tags.leisure,
    na = tags.natural;
  if (tags.amenity === 'parking') return tags.parking === 'underground' ? null : { kind: 'parking', rank: 5 };
  if (le === 'park' || le === 'garden') return { kind: 'park', rank: 3 };
  if (le === 'playground') return { kind: 'playground', rank: 6 };
  if (le === 'pitch' || le === 'sports_centre' || le === 'track') return { kind: 'pitch', rank: 6 };
  if (lu === 'grass' || lu === 'meadow' || lu === 'village_green' || lu === 'recreation_ground') return { kind: 'grass', rank: 3 };
  if (na === 'grassland' || na === 'heath') return { kind: 'grass', rank: 2 };
  if (na === 'scrub' || na === 'wood' || lu === 'forest') return { kind: 'scrub', rank: 4 };
  if (na === 'water' || lu === 'basin' || lu === 'reservoir') return { kind: 'water', rank: 4 };
  if (lu === 'residential') return { kind: 'residential', rank: 0 };
  if (lu === 'commercial' || lu === 'retail') return { kind: 'commercial', rank: 0 };
  if (lu === 'industrial' || lu === 'railway' || lu === 'garages') return { kind: 'industrial', rank: 0 };
  if (lu === 'military') return { kind: 'military', rank: 0 };
  if (lu === 'construction' || lu === 'brownfield') return { kind: 'construction', rank: 1 };
  return null;
}

function cleanRing(geometry: { lat: number; lon: number }[]): Vec2[] {
  const pts: Vec2[] = [];
  for (const g of geometry) {
    const p = project(g.lat, g.lon);
    const last = pts[pts.length - 1];
    if (!last || dist(last.x, last.y, p.x, p.y) > 0.75) pts.push(p);
  }
  if (pts.length > 1) {
    const a = pts[0]!,
      b = pts[pts.length - 1]!;
    if (dist(a.x, a.y, b.x, b.y) < 0.75) pts.pop();
  }
  if (pts.length >= 3 && signedArea(pts) < 0) pts.reverse();
  return pts;
}

const isClosed = (g: { lat: number; lon: number }[]): boolean =>
  g.length >= 4 && Math.abs(g[0]!.lat - g[g.length - 1]!.lat) < 1e-7 && Math.abs(g[0]!.lon - g[g.length - 1]!.lon) < 1e-7;

function skipWay(tags: Record<string, string>): boolean {
  const hw = tags.highway!;
  if (hw === 'corridor' || hw === 'elevator' || hw === 'proposed' || hw === 'platform') return true;
  if (tags.indoor === 'yes' || tags.location === 'underground') return true;
  if (tags.level !== undefined && tags.level !== '0') return true;
  // underground garages and pedestrian underpasses are not part of the surface world
  const layer = parseInt(tags.layer ?? '0', 10) || 0;
  const minor = ROAD_SPECS[hw]?.cls === 'service' || ROAD_SPECS[hw]?.cls === 'foot';
  if (tags.tunnel === 'yes' && layer < 0 && minor) return true;
  if (tags.area === 'yes') return true;
  return false;
}

function buildRoads(el: OsmElement, extent: AABB, roads: Road[]): void {
  const tags = el.tags!;
  if (skipWay(tags)) return;
  let hw = tags.highway!;
  const construction = hw === 'construction';
  if (construction) hw = tags.construction && ROAD_SPECS[tags.construction] ? tags.construction : 'residential';
  const spec = ROAD_SPECS[hw];
  if (!spec) return;
  let pts = el.geometry!.map((g) => project(g.lat, g.lon));
  let ids = el.nodes && el.nodes.length === pts.length ? el.nodes.slice() : pts.map(() => syntheticNode--);
  if (tags.oneway === '-1') {
    pts = pts.reverse();
    ids = ids.reverse();
  }
  const oneway = tags.oneway === 'yes' || tags.oneway === '-1' || tags.oneway === '1' || tags.junction === 'roundabout';
  const tagged = parseInt(tags.lanes ?? '', 10);
  let lanes = Number.isFinite(tagged) && tagged > 0 ? Math.min(tagged, 6) : oneway ? spec.lanesOneway : spec.lanesTwoway;
  if (!oneway && spec.cls !== 'service' && spec.cls !== 'track' && spec.cls !== 'foot') lanes = Math.max(2, lanes);
  let laneWidth = spec.laneWidth;
  if (tags.service === 'parking_aisle') laneWidth = 2.6;
  if (tags.service === 'driveway' || tags.service === 'drive-through') laneWidth = 1.9;
  const shoulder = spec.cls === 'foot' ? 0 : spec.cls === 'service' || spec.cls === 'track' ? 0.2 : 0.7;
  const width = (lanes * laneWidth + shoulder) * M;
  for (const piece of clipPolyline(pts, ids, extent)) {
    roads.push({
      id: roads.length,
      osmId: el.id,
      highway: hw,
      cls: spec.cls,
      name: tags.name ?? '',
      pts: piece.pts,
      nodeIds: piece.ids,
      oneway,
      lanes,
      laneWidth: laneWidth * M,
      width,
      drivable: spec.drivable,
      traffic: spec.traffic && !construction && tags.access !== 'private' && tags.access !== 'no',
      foot: spec.cls === 'foot',
      construction,
      unpaved: UNPAVED_SURFACES.has(tags.surface ?? ''),
      bridge: tags.bridge === 'yes' || tags.bridge === 'viaduct',
      service: tags.service ?? '',
      speed: spec.speed * M,
      rank: spec.rank,
      length: polylineLength(piece.pts),
      bbox: bboxOf(piece.pts),
    });
  }
}

/**
 * OSM models overpasses and underpasses as ways that cross without sharing a node.
 * The game world is a single level, so every such crossing becomes a real junction:
 * a shared node is inserted into both roads. Returns the number of junctions added.
 */
export function linkCrossings(roads: Road[]): number {
  interface Insert { i: number; t: number; id: number; p: Vec2 }
  const inserts = new Map<Road, Insert[]>();
  const push = (r: Road, ins: Insert): void => {
    let list = inserts.get(r);
    if (!list) inserts.set(r, (list = []));
    list.push(ins);
  };
  const drivable = roads.filter((r) => r.drivable);
  const END = 1.0 * M;
  let added = 0;
  for (let a = 0; a < drivable.length; a++) {
    const ra = drivable[a]!;
    for (let b = a + 1; b < drivable.length; b++) {
      const rb = drivable[b]!;
      if (ra.bbox.minX > rb.bbox.maxX || ra.bbox.maxX < rb.bbox.minX || ra.bbox.minY > rb.bbox.maxY || ra.bbox.maxY < rb.bbox.minY) continue;
      for (let i = 0; i + 1 < ra.pts.length; i++) {
        const p0 = ra.pts[i]!,
          p1 = ra.pts[i + 1]!;
        for (let j = 0; j + 1 < rb.pts.length; j++) {
          const ia = ra.nodeIds[i],
            ib = ra.nodeIds[i + 1],
            ja = rb.nodeIds[j],
            jb = rb.nodeIds[j + 1];
          if (ia === ja || ia === jb || ib === ja || ib === jb) continue;
          const q0 = rb.pts[j]!,
            q1 = rb.pts[j + 1]!;
          const rx = p1.x - p0.x,
            ry = p1.y - p0.y,
            sx = q1.x - q0.x,
            sy = q1.y - q0.y;
          const den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((q0.x - p0.x) * sy - (q0.y - p0.y) * sx) / den;
          const u = ((q0.x - p0.x) * ry - (q0.y - p0.y) * rx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const la = Math.hypot(rx, ry),
            lb = Math.hypot(sx, sy);
          const nearA = t * la < END ? ia : (1 - t) * la < END ? ib : undefined;
          const nearB = u * lb < END ? ja : (1 - u) * lb < END ? jb : undefined;
          if (nearA !== undefined && nearB !== undefined) continue; // two existing nodes on top of each other
          const p = { x: p0.x + rx * t, y: p0.y + ry * t };
          if (nearA !== undefined) push(rb, { i: j, t: u, id: nearA, p: t * la < END ? p0 : p1 });
          else if (nearB !== undefined) push(ra, { i, t, id: nearB, p: u * lb < END ? q0 : q1 });
          else {
            const id = syntheticNode--;
            push(ra, { i, t, id, p });
            push(rb, { i: j, t: u, id, p });
          }
          added++;
        }
      }
    }
  }
  for (const [road, list] of inserts) {
    list.sort((x, y) => y.i - x.i || y.t - x.t);
    for (const ins of list) {
      road.pts.splice(ins.i + 1, 0, ins.p);
      road.nodeIds.splice(ins.i + 1, 0, ins.id);
    }
    road.length = polylineLength(road.pts);
    road.bbox = bboxOf(road.pts);
  }
  return added;
}

const POI_KEYS = ['amenity', 'shop', 'office', 'tourism', 'leisure'] as const;

/** Convert Overpass JSON (`out geom`) into typed, projected game geometry. */
export function parseOsm(data: OsmData): ParsedMap {
  const bounds = projectBBox(data.bbox ?? MAP_BBOX);
  const extent: AABB = {
    minX: bounds.minX - CLIP_MARGIN,
    minY: bounds.minY - CLIP_MARGIN,
    maxX: bounds.maxX + CLIP_MARGIN,
    maxY: bounds.maxY + CLIP_MARGIN,
  };
  const inExtent = (p: Vec2): boolean => p.x >= extent.minX && p.x <= extent.maxX && p.y >= extent.minY && p.y <= extent.maxY;
  const map: ParsedMap = {
    bounds, extent, roads: [], buildings: [], areas: [], landmarks: [],
    crossings: [], signals: [], busStops: [], trees: [],
  };

  for (const el of data.elements) {
    const tags = el.tags;
    if (!tags) continue;
    if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      const p = project(el.lat, el.lon);
      if (!inExtent(p)) continue;
      if (tags.highway === 'crossing') map.crossings.push({ id: el.id, x: p.x, y: p.y });
      else if (tags.highway === 'traffic_signals') map.signals.push({ id: el.id, x: p.x, y: p.y });
      else if (tags.natural === 'tree') map.trees.push(p);
      else if (tags.highway === 'bus_stop') {
        const lm: Landmark = { id: el.id, name: tags.name ?? 'Bus stop', kind: 'bus_stop', x: p.x, y: p.y, indoor: false };
        map.busStops.push(lm);
        if (tags.name) map.landmarks.push(lm);
      } else {
        const key = POI_KEYS.find((k) => tags[k]);
        const name = tags.name ?? tags.brand ?? tags.operator;
        if (name) map.landmarks.push({ id: el.id, name, kind: key ? tags[key]! : 'place', x: p.x, y: p.y, indoor: false });
      }
      continue;
    }
    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    if (tags.highway) {
      buildRoads(el, extent, map.roads);
      continue;
    }
    if (!isClosed(el.geometry)) continue;
    const pts = cleanRing(el.geometry);
    if (pts.length < 3) continue;
    const areaM2 = Math.abs(signedArea(pts)) / (M * M);
    const bbox = bboxOf(pts);
    if (tags.building) {
      if (areaM2 < 6) continue;
      const seed = hash32(Math.abs(el.id) + 7919);
      const kind = classifyBuilding(tags, areaM2);
      const tagLevels = parseFloat(tags['building:levels'] ?? '');
      const levels = Number.isFinite(tagLevels) && tagLevels > 0 ? Math.round(tagLevels) : defaultLevels(kind, areaM2, seed);
      const tagHeight = parseFloat(tags.height ?? '');
      const height = Number.isFinite(tagHeight) && tagHeight > 0 ? tagHeight : levels * levelHeight(kind) + (kind === 'canopy' ? 0 : 1.2);
      const center = centroid(pts);
      const b: Building = {
        id: map.buildings.length, osmId: el.id, kind, rawKind: tags.building, name: tags.name ?? '',
        houseNumber: (tags['addr:housenumber'] ?? '').trim(),
        pts, levels, height, canopy: kind === 'canopy', bbox, center, area: areaM2, seed,
      };
      map.buildings.push(b);
      if (b.name && !b.canopy) {
        map.landmarks.push({ id: el.id, name: b.name, kind: 'building', x: center.x, y: center.y, indoor: false });
      } else if (/^бл\.?\s*\d/i.test(b.houseNumber) && !b.canopy) {
        // numbered apartment blocks are how locals name places: make them findable by anchors
        map.landmarks.push({ id: el.id, name: b.houseNumber, kind: 'block', x: center.x, y: center.y, indoor: false });
      }
      continue;
    }
    const cls = classifyArea(tags);
    if (cls) {
      map.areas.push({ id: map.areas.length, kind: cls.kind, name: tags.name ?? '', pts, bbox, area: areaM2, rank: cls.rank });
    }
  }
  linkCrossings(map.roads);
  // big zones first, details last
  map.areas.sort((a, b) => a.rank - b.rank || b.area - a.area);
  return map;
}
