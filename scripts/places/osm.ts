/**
 * OpenStreetMap, every tag: one Overpass query over the played area for everything
 * that can be a place, kept as it came (`raw/osm/overpass.json`). The baked game map
 * (scripts/fetch-map.mjs) stays the geometry; this is the richer file keyed by OSM id.
 */
import { PLACES_IMPORT } from '../../src/data/places';
import type { Calls } from './calls';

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

export async function fetchOsm(calls: Calls, bbox: BBox, refreshDays?: number): Promise<OsmElement[]> {
  const body = `data=${encodeURIComponent(overpassQuery(bbox))}`;
  let lastError: unknown = null;
  for (const url of ENDPOINTS) {
    try {
      const data = await calls.json<{ elements: OsmElement[] }>(
        OSM_FILE,
        'overpass',
        undefined,
        (f) => f(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT } }),
        // Overpass says a timeout or a full server in `remark`, with what it got so far
        { maxDays: refreshDays, valid: (d) => Array.isArray(d.elements) && d.elements.length > 0 && !(d as { remark?: string }).remark },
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
