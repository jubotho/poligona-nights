import { BUILDING_STYLES, HOME } from '../data/buildings';
import { MAP_BBOX, preferHome, project } from './GeoProjection';
import type { CanopyData, ImageryManifest, PhotoCarsData } from './Imagery';
import { parseOsm } from './OsmParser';
import { storeyHeight } from './osmTags';
import type { OsmData, ParsedMap } from './OsmParser';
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

/** Does a building answer to this block number, name or OSM way id? */
export function buildingMatches(b: { osmId: number; name: string; houseNumber: string }, match: string | number): boolean {
  if (typeof match === 'number') return b.osmId === match;
  const q = match.trim().toLowerCase();
  return q !== '' && (b.houseNumber.toLowerCase() === q || b.name.toLowerCase() === q);
}

/** Give the buildings listed in `src/data/buildings.ts` their real colours and heights. */
function applyBuildingStyles(map: ParsedMap): ParsedMap {
  for (const style of BUILDING_STYLES) {
    // block numbers repeat across Sofia: the home district's block is the one meant
    const hits = preferHome(map.buildings.filter((b) => buildingMatches(b, style.match)), (b) => b.center);
    for (const b of hits) {
      if (style.wall) b.wallColor = style.wall;
      if (style.trim) b.trimColor = style.trim;
      if (style.label) b.label = style.label;
      if (style.levels && style.levels > 0) {
        b.levels = style.levels;
        b.height = style.levels * storeyHeight(b.kind) + 1.2;
      }
    }
  }
  return map;
}

function findHome(map: ParsedMap): WorldExtras['home'] {
  const b = preferHome(map.buildings.filter((o) => buildingMatches(o, HOME.match)), (o) => o.center)[0];
  return b ? { x: b.center.x, y: b.center.y, label: HOME.label } : null;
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
 * Optional aerial imagery baked by `npm run fetch-imagery`: the tile manifest and
 * the tree crowns detected in the photos. Both only make sense on the real map.
 */
async function loadImageryExtras(): Promise<WorldExtras> {
  // `?imagery=off` plays without the photos even when they are baked: how a public build looks
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('imagery') === 'off') return {};
  const [manifest, canopy, surfaces, cars] = await Promise.all([
    fetchJson<ImageryManifest>('imagery/manifest.json'),
    fetchJson<CanopyData>('imagery/canopy.json'),
    fetchJson<{ unpaved?: number[] }>('imagery/surfaces.json'),
    fetchJson<PhotoCarsData>('imagery/cars.json'),
  ]);
  if (!manifest || !manifest.levels || Object.keys(manifest.levels).length === 0) return {};
  return {
    imagery: manifest,
    canopy: canopy?.trees?.map(([lat, lon, r]) => ({ ...project(lat, lon), r })),
    unpaved: surfaces?.unpaved,
    // heading clockwise from north → angle from east, y south
    photoCars: cars?.cars?.map(([lat, lon, h]) => ({ ...project(lat, lon), angle: ((h - 90) * Math.PI) / 180 })),
  };
}

/**
 * Loads the world. Order: baked local file → one live Overpass request →
 * procedural city. The network is only ever touched when the baked file is missing.
 */
export async function loadWorldMap(onStatus: (msg: string) => void = () => {}): Promise<WorldMap> {
  try {
    onStatus('Loading Poligona street data…');
    const res = await fetch(`${import.meta.env.BASE_URL}poligona_map.json`);
    if (res.ok) {
      const json: unknown = await res.json();
      if (looksValid(json)) {
        onStatus('Loading aerial imagery…');
        const parsed = applyBuildingStyles(parseOsm(json));
        return new WorldMap(parsed, 'baked', { ...(await loadImageryExtras()), home: findHome(parsed) });
      }
    }
  } catch (err) {
    console.warn('[map] baked map unavailable:', err);
  }
  try {
    onStatus('Baked map missing — asking Overpass once…');
    const parsed = applyBuildingStyles(parseOsm(await fetchLiveOverpass()));
    return new WorldMap(parsed, 'overpass', { home: findHome(parsed) });
  } catch (err) {
    console.warn('[map] live Overpass failed, generating a procedural district:', err);
  }
  onStatus('Offline — generating a procedural district…');
  return new WorldMap(parseOsm(generateProceduralOsm()), 'procedural');
}
