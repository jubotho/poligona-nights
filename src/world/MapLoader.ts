import { TEXT } from '../data/text';
import { MAP_BBOX } from './GeoProjection';
import type { ImageryManifest } from './Imagery';
import { decodeOverview, joinCells, readable } from './MapData';
import type { CellRows, MapIndex, OverviewRows } from './MapData';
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

/** How long one request for a piece of the map may take (ms): a line that hangs must not hold its place for good. */
const PATIENCE = 20000;

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${path}`, { signal: AbortSignal.timeout(PATIENCE) });
    // a dev server answers unknown paths with index.html: only accept real JSON
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * The baked map's index as our server has it: `missing` when the server answers that it
 * has none (nothing was baked), `down` when it does not answer as it should (it is
 * starting again after a deploy, or the line is gone): then one waits, and never asks
 * anyone else for a map.
 */
async function askIndex(): Promise<MapIndex | 'missing' | 'down'> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}api/map/index.json`, { cache: 'no-cache', signal: AbortSignal.timeout(PATIENCE) });
    if (res.status === 404) return 'missing';
    if (!res.ok) return 'down';
    // a host with no game server behind it answers any path with the page
    if (!(res.headers.get('content-type') ?? '').includes('json')) return 'missing';
    const index = (await res.json()) as MapIndex;
    return readable(index) ? index : 'missing';
  } catch {
    return 'down';
  }
}

/** A piece of the map under its bake's id; `stale` hears when the server has another bake by now. */
async function fetchPiece<T>(path: string, stale: () => void): Promise<T | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${path}`, { signal: AbortSignal.timeout(PATIENCE) });
    if (res.status === 409) stale();
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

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
 * alone, which runs the whole simulation here). A server that does not answer is waited
 * for: a player can only play on its map. Only when it says it has no baked map at all:
 * one live Overpass request, else a procedural city.
 * `stale`: called when the server turns out to have another bake than the one opened
 * (a deploy in between): the page must load itself again.
 */
export async function openMap(onStatus: (msg: string) => void, whole: boolean, cfg: StreamConfig, stale: () => void = () => {}): Promise<OpenMap> {
  try {
    onStatus(TEXT.loading.streets);
    let index = await askIndex();
    // an automated run gives up after a while (and plays on a fallback); a player waits
    for (let tries = 1; index === 'down' && (!whole || tries < 5); tries++) {
      onStatus(TEXT.loading.waiting);
      await pause(Math.min(5000, 1000 * tries));
      index = await askIndex();
    }
    if (typeof index === 'object') {
      const found = index;
      const imagery = loadImagery();
      const piece = (key: string): Promise<CellRows | null> => fetchPiece<CellRows>(cellUrl(found, key), stale);
      if (whole) {
        const cells = await Promise.all(found.cells.map(piece));
        if (cells.every((c): c is CellRows => c !== null)) {
          onStatus(TEXT.loading.imagery);
          return { world: WorldMap.fromData(joinCells(found, cells), 'baked', await imagery), stream: null, id: found.id };
        }
      } else {
        const world = WorldMap.streamed(found, await imagery);
        const stream = new MapStream(world, found, piece, cfg);
        // the whole map from far off, for the maps: it may come when it comes
        void fetchPiece<OverviewRows>(`api/map/overview.json?v=${found.id}`, stale).then((rows) => {
          if (rows && Array.isArray(rows.roads) && Array.isArray(rows.areas)) world.overview = decodeOverview(rows);
        });
        // the streets round the start before anything is shown; what is slow to come joins later
        const settle = (): Promise<boolean> => stream.settle(found.start[0], found.start[1], () => pause(16));
        await settle();
        while (world.roads.length === 0) {
          onStatus(TEXT.loading.waiting);
          await pause(1000);
          await settle();
        }
        return { world, stream, id: found.id };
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
