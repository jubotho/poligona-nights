import { TEXT } from '../data/text';
import { MAP_BBOX, project } from './GeoProjection';
import type { CanopyData, ImageryManifest, PhotoCarsData } from './Imagery';
import { parseOsm } from './OsmParser';
import type { OsmData } from './OsmParser';
import { generateProceduralOsm } from './ProceduralMap';
import { WorldMap } from './WorldMap';
import type { WorldExtras } from './WorldMap';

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
 * Optional aerial imagery baked by `npm run fetch-imagery`: the tile manifest (the
 * minimap and the Tab map), the parked cars and the tree crowns detected in the photos.
 * They only make sense on the real map.
 */
async function loadImageryExtras(): Promise<WorldExtras> {
  // `?imagery=off` plays without the photos even when they are baked: how a public build looks
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('imagery') === 'off') return {};
  const [manifest, cars, canopy] = await Promise.all([
    fetchJson<ImageryManifest>('imagery/manifest.json'),
    fetchJson<PhotoCarsData>('imagery/cars.json'),
    fetchJson<CanopyData>('imagery/canopy.json'),
  ]);
  return imageryExtras(manifest, cars, canopy);
}

/**
 * The extras from the imagery files as read (null: not there). The game server reads the
 * same files from its disk (`server/sharedWorld.ts`), so it parks cars where the browsers do.
 */
export function imageryExtras(manifest: ImageryManifest | null, cars: PhotoCarsData | null, canopy: CanopyData | null): WorldExtras {
  if (!manifest || !manifest.levels || Object.keys(manifest.levels).length === 0) return {};
  return {
    imagery: manifest,
    // heading clockwise from north → angle from east, y south
    photoCars: cars?.cars?.map(([lat, lon, h]) => ({ ...project(lat, lon), angle: ((h - 90) * Math.PI) / 180 })),
    crowns: canopy?.trees?.map(([lat, lon, r]) => ({ ...project(lat, lon), r })),
  };
}

/** The baked map as read from its file, with its imagery extras; null when the file is not a map. */
export function bakedWorld(json: unknown, extras: WorldExtras): WorldMap | null {
  return looksValid(json) ? new WorldMap(parseOsm(json), 'baked', extras) : null;
}

/**
 * Loads the world. Order: baked local file → one live Overpass request →
 * procedural city. The network is only ever touched when the baked file is missing.
 */
export async function loadWorldMap(onStatus: (msg: string) => void = () => {}): Promise<WorldMap> {
  try {
    onStatus(TEXT.loading.streets);
    const res = await fetch(`${import.meta.env.BASE_URL}poligona_map.json`);
    if (res.ok) {
      const json: unknown = await res.json();
      if (looksValid(json)) {
        onStatus(TEXT.loading.imagery);
        const parsed = parseOsm(json);
        return new WorldMap(parsed, 'baked', await loadImageryExtras());
      }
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
