import { bboxOf, centroid, hash32, M, polylineLength, signedArea } from '../core/math';
import type { AABB, Vec2 } from '../core/math';
import { ROAD_WIDTHS } from '../data/roadWidths';
import { MAP_BBOX, project, projectBBox } from './GeoProjection';
import { cleanRing, CLIP_MARGIN, clipPolyline, isClosed, linkCrossings, newNodeId } from './osmGeometry';
import { classifyArea, classifyBuilding, defaultLevels, levelHeight, ROAD_SPECS, skipWay, UNPAVED_SURFACES } from './osmTags';
import { deckLevel, setDeckEnds } from './roadLevels';
import type { DeckEnd } from './roadLevels';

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
  /**
   * 0: on the ground. 1 and up: the deck of a bridge cars drive on, a higher one over a
   * lower (`world/roadLevels.ts`). A level is a world of its own: what is on one never
   * meets what is on another, and streets of two levels that cross do not join.
   */
  level: number;
  /** A deck's first and last end (absent on the ground): where it is come onto and left. */
  ends?: [DeckEnd, DeckEnd];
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
  /** Roof lettering that replaces the mapped house number. */
  label?: string;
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
  /** `addr:street` as mapped, or '': tells apart places of one name (two branches of a chain). */
  street?: string;
}

export interface ParsedMap {
  /** Playable rectangle (projected bbox). */
  bounds: AABB;
  /** Geometry is clipped to this slightly larger rectangle. */
  extent: AABB;
  roads: Road[];
  buildings: Building[];
  areas: LandArea[];
  landmarks: Landmark[];
  busStops: Landmark[];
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
  let ids = el.nodes && el.nodes.length === pts.length ? el.nodes.slice() : pts.map(() => newNodeId());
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
  const name = tags.name ?? '';
  // OSM's lanes leave out shoulders and parking strips: a street measured on the photos keeps its real width
  const real = ROAD_WIDTHS.find((f) => f.street === name && f.lanes === lanes && f.oneway === oneway);
  const width = Math.max(lanes * laneWidth + shoulder, real?.width ?? 0) * M;
  for (const piece of clipPolyline(pts, ids, extent)) {
    roads.push({
      id: roads.length,
      osmId: el.id,
      highway: hw,
      cls: spec.cls,
      name,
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
      level: deckLevel(tags, spec.drivable),
      service: tags.service ?? '',
      speed: spec.speed * M,
      rank: spec.rank,
      length: polylineLength(piece.pts),
      bbox: bboxOf(piece.pts),
    });
  }
}

const POI_KEYS = ['amenity', 'shop', 'office', 'tourism', 'leisure', 'place'] as const;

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
    busStops: [],
  };

  for (const el of data.elements) {
    const tags = el.tags;
    if (!tags) continue;
    if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      const p = project(el.lat, el.lon);
      if (!inExtent(p)) continue;
      if (tags.highway === 'bus_stop') {
        const lm: Landmark = { id: el.id, name: tags.name ?? 'Bus stop', kind: 'bus_stop', x: p.x, y: p.y, indoor: false };
        map.busStops.push(lm);
        if (tags.name) map.landmarks.push(lm);
      } else {
        const key = POI_KEYS.find((k) => tags[k]);
        const name = tags.name ?? tags.brand ?? tags.operator;
        if (name) map.landmarks.push({ id: el.id, name, kind: key ? tags[key]! : 'place', x: p.x, y: p.y, indoor: false, street: tags['addr:street'] ?? '' });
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
        map.landmarks.push({ id: el.id, name: b.name, kind: 'building', x: center.x, y: center.y, indoor: false, street: tags['addr:street'] ?? '' });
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
  setDeckEnds(map.roads);
  // big zones first, details last
  map.areas.sort((a, b) => a.rank - b.rank || b.area - a.area);
  return map;
}
