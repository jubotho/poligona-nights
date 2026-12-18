/**
 * OpenStreetMap, every tag: an Overpass query for everything that can be a place, kept
 * as it came: the district in one (`raw/osm/overpass.json`), the city in pieces of its
 * `piece` degrees (`raw/osm/<city>/<row>_<col>.json`, as `npm run fetch-map` cuts it),
 * one at a time with a pause. The baked game map (scripts/fetch-map.mjs) stays the
 * geometry; this is the richer file keyed by OSM id.
 */
import { PLACES_IMPORT } from '../../src/data/places';
import type { Calls } from './calls';
import type { Progress } from './progress';

export interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** A place OSM knows: its kind is the value of the first key of `kindKeys` it has. */
export interface OsmPlace {
  id: string;
  kind: string;
  kindKey: string;
  lat: number;
  lon: number;
  tags: Record<string, string>;
  /** The name a nameless block goes by ("бл. 57"). */
  label?: string;
}

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
export const OSM_FILE = 'osm/overpass.json';

/** What OSM is asked for: the district (no `piece`: one query) or the city in pieces. */
export interface OsmArea {
  name: string;
  bbox: BBox;
  piece?: number;
}

export interface OsmPiece extends BBox {
  key: string;
  file: string;
}

/** The area cut into pieces of at most `piece` degrees of latitude (1.4 × of longitude) a side. */
export function osmPieces(area: OsmArea): OsmPiece[] {
  const b = area.bbox;
  if (!area.piece) return [{ key: 'all', file: OSM_FILE, ...b }];
  const rows = Math.ceil((b.north - b.south) / area.piece - 1e-9);
  const cols = Math.ceil((b.east - b.west) / (area.piece * 1.4) - 1e-9);
  const out: OsmPiece[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const key = `${i}_${j}`;
      out.push({
        key,
        file: `osm/${area.name}/${key}.json`,
        south: b.south + ((b.north - b.south) * i) / rows,
        north: b.south + ((b.north - b.south) * (i + 1)) / rows,
        west: b.west + ((b.east - b.west) * j) / cols,
        east: b.west + ((b.east - b.west) * (j + 1)) / cols,
      });
    }
  }
  return out;
}

/**
 * The places OSM has in the area, one piece after another (a place on two pieces once).
 * A piece no server gives now is left out (`missing`) and asked on the next run.
 */
export async function fetchOsmPlaces(
  calls: Calls,
  area: OsmArea,
  refreshDays?: number,
  progress?: Progress,
  retryMs: number = PLACES_IMPORT.overpassRetryMs,
): Promise<{ places: OsmPlace[]; missing: string[] }> {
  const pieces = osmPieces(area);
  const byId = new Map<string, OsmPlace>();
  const missing: string[] = [];
  progress?.phase('osm', pieces.length);
  for (const piece of pieces) {
    try {
      for (const p of osmPlaces(await fetchOsm(calls, piece, refreshDays, piece.file, pieces.length > 1, retryMs))) byId.set(p.id, p);
    } catch (e) {
      if (pieces.length === 1) throw e;
      missing.push(piece.key);
      progress?.count('osmMissing', missing.join(' '));
    }
    progress?.count('osmPlaces', byId.size);
    progress?.tick(`piece ${piece.key}, ${byId.size} places`);
  }
  return { places: [...byId.values()], missing };
}
const SKIP_KINDS = new Set<string>(PLACES_IMPORT.skipKinds);

export function overpassQuery(b: BBox): string {
  const keys = PLACES_IMPORT.kindKeys.filter((k) => k !== 'highway');
  return `[out:json][timeout:240][bbox:${b.south},${b.west},${b.north},${b.east}];
(
${keys.map((k) => `  nwr["${k}"];`).join('\n')}
  node["highway"="bus_stop"];
  way["building"]["addr:housenumber"];
  relation["building"]["addr:housenumber"];
  nwr["building"]["name"];
);
out tags center;`;
}

/**
 * One query's elements, from raw/ or asked of each server in turn (twice round, a
 * minute apart). A piece of the city may hold nothing (`mayBeEmpty`); the district not.
 */
export async function fetchOsm(calls: Calls, bbox: BBox, refreshDays?: number, file = OSM_FILE, mayBeEmpty = false, retryMs: number = PLACES_IMPORT.overpassRetryMs): Promise<OsmElement[]> {
  const body = `data=${encodeURIComponent(overpassQuery(bbox))}`;
  let lastError: unknown = null;
  for (const [round, url] of [...ENDPOINTS, ...ENDPOINTS].entries()) {
    if (round === ENDPOINTS.length) await new Promise((r) => setTimeout(r, retryMs));
    try {
      const data = await calls.json<{ elements: OsmElement[] }>(
        file,
        'overpass',
        undefined,
        (f) => f(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT } }),
        // Overpass says a timeout or a full server in `remark`, with what it got so far
        { maxDays: refreshDays, valid: (d) => Array.isArray(d.elements) && (mayBeEmpty || d.elements.length > 0) && !(d as { remark?: string }).remark },
      );
      if (!data) throw new Error('OSM is not kept in raw/ and may not be asked now (--offline or the budget)');
      return data.elements;
    } catch (e) {
      lastError = e;
      if (String(e).includes('not kept')) break;
    }
  }
  throw lastError;
}

export const USER_AGENT = 'PoligonaNights-places-import/1.0 (+https://poligona.net)';

/** The block number or address a building is known by, as the game paints it. */
function blockName(t: Record<string, string>): string | null {
  const hn = (t['addr:housenumber'] ?? '').trim();
  if (!hn) return null;
  if (/^бл/i.test(hn)) return hn.replace(/^бл\.?\s*/i, 'бл. ');
  return t['addr:street'] ? `${t['addr:street']} ${hn}` : `бл. ${hn}`;
}

/**
 * The places among OSM's elements: a point or area with a kind and a name, brand or
 * operator; a named bus stop; a named building; a building with a block number.
 */
export function osmPlaces(elements: OsmElement[]): OsmPlace[] {
  const out: OsmPlace[] = [];
  for (const e of elements) {
    const t = e.tags;
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (!t || lat === undefined || lon === undefined) continue;
    const id = `${e.type[0]}${e.id}`;
    const named = t.name ?? t.brand ?? t.operator;
    const key = PLACES_IMPORT.kindKeys.find((k) => t[k] && (k !== 'highway' || t[k] === 'bus_stop') && t[k] !== 'no');
    if (key && named && !SKIP_KINDS.has(t[key])) {
      // the kind as the game map has it (`shop=yes` is `yes`); a list's first
      out.push({ id, kind: t[key].split(';')[0].trim(), kindKey: key, lat, lon, tags: t });
    } else if (t.building) {
      if (t.name) out.push({ id, kind: 'building', kindKey: 'building', lat, lon, tags: t });
      else {
        const label = blockName(t);
        if (label) out.push({ id, kind: 'block', kindKey: 'addr:housenumber', lat, lon, tags: t, label });
      }
    }
  }
  return out;
}
