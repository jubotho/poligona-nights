import { M } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { CanopyData, PhotoCarsData } from './Imagery';
import { photoExtras } from './Imagery';
import { MAP_CELLS } from '../data/map';
import { cutCells, encodeMap, MAP_FORMAT, overviewOf } from './MapData';
import type { CellRows, MapData, MapIndex, OverviewRows } from './MapData';
import { parseOsm } from './OsmParser';
import type { OsmData } from './OsmParser';
import { DISTRICT_PLACES, WorldMap } from './WorldMap';

/** What a map is baked from: the street data, and what was found in the aerial photos (when they were taken). */
export interface BakeInput {
  osm: OsmData & { source?: string; fetched?: string };
  cars: PhotoCarsData | null;
  canopy: CanopyData | null;
  /** A cell's edge in metres (`MAP_CELLS.size`). */
  cell: number;
}

export interface BakedMap {
  index: MapIndex;
  /** Each cell's rows by `cx_cy`. */
  cells: Map<string, CellRows>;
  /** The whole map from far off (`overview.json`). */
  overview: OverviewRows;
}

/** A 53-bit hash of a string, as hex: enough to tell one bake from the next. */
function hash(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** The built world of a `WorldMap` that worked itself out, as the data a bake keeps. */
export function mapDataOf(w: WorldMap): MapData {
  return {
    bounds: w.bounds, extent: w.extent, roads: w.roads, buildings: w.buildings, areas: w.areas, landmarks: w.landmarks,
    busStops: w.busStops, parkingSpots: w.parkingSpots, crowns: w.crowns, lamps: w.streetLamps,
  };
}

/**
 * Bakes a map: builds the world once from the raw street data (the same `WorldMap` a
 * fallback map builds at start), and cuts what it worked out into cells. Pure: the same
 * input gives the same cells, so the page and the game server always read one world.
 */
export function bakeMap(input: BakeInput): BakedMap {
  const world = new WorldMap(parseOsm(input.osm), 'baked', photoExtras(input.cars, input.canopy));
  const cells = cutCells(encodeMap(mapDataOf(world)), input.cell, world.extent, { cells: MAP_CELLS.wideArea, seam: MAP_CELLS.seam });
  const overview = overviewOf(world, MAP_CELLS.overview);
  const keys = [...cells.keys()].sort();
  let id = hash(JSON.stringify(overview));
  for (const k of keys) id = hash(id + k + JSON.stringify(cells.get(k)));
  const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
  const index: MapIndex = {
    version: MAP_FORMAT,
    id: '',
    cell: input.cell,
    bounds: world.bounds,
    extent: world.extent,
    cells: keys,
    districts: world.landmarks.filter((l) => DISTRICT_PLACES.has(l.kind)).map((l) => [l.name, Math.round(l.x), Math.round(l.y)]),
    start: [Math.round(start.x), Math.round(start.y)],
    source: input.osm.source ?? 'OpenStreetMap contributors (ODbL)',
    fetched: input.osm.fetched ?? '',
    counts: {
      km2: Math.round(((world.bounds.maxX - world.bounds.minX) * (world.bounds.maxY - world.bounds.minY)) / (M * M) / 1e4) / 100,
      cells: keys.length,
      roads: world.roads.length,
      junctions: world.nav.nodes.length,
      buildings: world.buildings.length,
      areas: world.areas.length,
      places: world.landmarks.length,
      parking: world.parkingSpots.length,
      crowns: world.crowns.length,
      lamps: world.streetLamps.length,
    },
  };
  // the id is of everything a page reads: the cells, the overview, and the index itself
  index.id = hash(id + JSON.stringify(index));
  return { index, cells, overview };
}
