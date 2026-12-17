import { TEXT } from '../data/text';
import { MAP_BBOX } from './GeoProjection';
import type { ImageryManifest } from './Imagery';
import { joinCells } from './MapData';
import type { CellRows, MapIndex } from './MapData';
import { MapStream } from './MapStream';
import type { StreamConfig } from './MapStream';
import { parseOsm } from './OsmParser';
import type { OsmData } from './OsmParser';
import { generateProceduralOsm } from './ProceduralMap';
import { WorldMap } from './WorldMap';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

function looksValid(data: unknown): data is OsmData {
  const d = data as OsmData | null;
  return !!d && Array.isArray(d.elements) && d.elements.length > 100;
}

async function fetchLiveOverpass(): Promise<OsmData> {
  const b = MAP_BBOX;
  const query = `[out:json][timeout:25][bbox:${b.south},${b.west},${b.north},${b.east}];
(way["highway"];way["building"];way["landuse"];way["leisure"];way["amenity"="parking"];
node["amenity"];node["shop"];node["highway"="bus_stop"];node["highway"="crossing"];node["name"];);out geom;`;
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(query),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
  const json: unknown = await res.json();
  if (!looksValid(json)) throw new Error('Overpass returned no usable data');
  return { ...json, bbox: b };
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
    // a dev server answers unknown paths with index.html: only accept real JSON
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * The aerial photos' manifest, baked by `npm run fetch-imagery`: the minimap and the Tab
 * map draw them. (The parked cars and tree crowns found in them are in the baked map.)
 */
async function loadImagery(): Promise<ImageryManifest | null> {
  // `?imagery=off` plays without the photos even when they are baked: how a public build looks
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('imagery') === 'off') return null;
  const manifest = await fetchJson<ImageryManifest>('imagery/manifest.json');
  return manifest && manifest.levels && Object.keys(manifest.levels).length > 0 ? manifest : null;
}

const cellUrl = (index: MapIndex, key: string): string => `api/map/c/${key}.json?v=${index.id}`;

/** The world, and what keeps it loaded round the player when only a part of it is held. */
export interface OpenMap {
  world: WorldMap;
  stream: MapStream | null;
  /** The baked map's id (''): the game server says its own on joining, and they must be one map. */
  id: string;
}

/**
 * Opens the world. The baked map comes from our server (`server/mapFiles.ts`): streamed
 * for a player (only the cells round them, `MapStream`), all of it when `whole` (a game
 * alone, which runs the whole simulation here). Without a baked map: one live Overpass
 * request, else a procedural city; Overpass is only ever touched when the map is missing.
 */
export async function openMap(onStatus: (msg: string) => void, whole: boolean, cfg: StreamConfig): Promise<OpenMap> {
  try {
    onStatus(TEXT.loading.streets);
    const index = await fetchJson<MapIndex>('api/map/index.json');
    if (index && Array.isArray(index.cells) && index.cells.length > 0) {
      const imagery = loadImagery();
      if (whole) {
        const cells = await Promise.all(index.cells.map((key) => fetchJson<CellRows>(cellUrl(index, key))));
        if (cells.every((c): c is CellRows => c !== null)) {
          onStatus(TEXT.loading.imagery);
          return { world: WorldMap.fromData(joinCells(index, cells), 'baked', await imagery), stream: null, id: index.id };
        }
      } else {
        const world = WorldMap.streamed(index, await imagery);
        const stream = new MapStream(world, index, (key) => fetchJson<CellRows>(cellUrl(index, key)), cfg);
        // the streets round the start before anything is shown; what is slow to come joins later
        await stream.settle(index.start[0], index.start[1], () => new Promise((done) => setTimeout(done, 16)));
        if (world.roads.length > 0) return { world, stream, id: index.id };
      }
    }
  } catch (err) {
    console.warn('[map] baked map unavailable:', err);
  }
  try {
    onStatus(TEXT.loading.overpass);
    const parsed = parseOsm(await fetchLiveOverpass());
    return { world: new WorldMap(parsed, 'overpass'), stream: null, id: '' };
  } catch (err) {
    console.warn('[map] live Overpass failed, generating a procedural district:', err);
  }
  onStatus(TEXT.loading.offline);
  return { world: new WorldMap(parseOsm(generateProceduralOsm()), 'procedural'), stream: null, id: '' };
}
