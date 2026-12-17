import { TEXT } from '../data/text';
import { MAP_BBOX } from './GeoProjection';
import type { ImageryManifest } from './Imagery';
import { joinCells } from './MapData';
import type { CellRows, MapIndex } from './MapData';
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

/** The baked map from our server (`server/mapFiles.ts`), all of its cells; null when there is none. */
async function loadBaked(): Promise<{ index: MapIndex; cells: CellRows[] } | null> {
  const index = await fetchJson<MapIndex>('api/map/index.json');
  if (!index || !Array.isArray(index.cells) || index.cells.length === 0) return null;
  const cells = await Promise.all(index.cells.map((key) => fetchJson<CellRows>(`api/map/c/${key}.json?v=${index.id}`)));
  return cells.every((c): c is CellRows => c !== null) ? { index, cells } : null;
}

/**
 * Loads the world. Order: the baked map from our server → one live Overpass request →
 * procedural city. Overpass is only ever touched when the baked map is missing.
 */
export async function loadWorldMap(onStatus: (msg: string) => void = () => {}): Promise<WorldMap> {
  try {
    onStatus(TEXT.loading.streets);
    const baked = await loadBaked();
    if (baked) {
      onStatus(TEXT.loading.imagery);
      return WorldMap.fromData(joinCells(baked.index, baked.cells), 'baked', await loadImagery());
    }
  } catch (err) {
    console.warn('[map] baked map unavailable:', err);
  }
  try {
    onStatus(TEXT.loading.overpass);
    const parsed = parseOsm(await fetchLiveOverpass());
    return new WorldMap(parsed, 'overpass');
  } catch (err) {
    console.warn('[map] live Overpass failed, generating a procedural district:', err);
  }
  onStatus(TEXT.loading.offline);
  return new WorldMap(parseOsm(generateProceduralOsm()), 'procedural');
}
