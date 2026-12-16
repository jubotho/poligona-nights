/**
 * Google Places (New), run only on our server (the key works only from its address).
 *
 * - **The grid** (Nearby Search Pro): squares over the area, each asked once for the 20
 *   places nearest its middle; a full square splits in four, down to `gridMinMeters`.
 *   Kept as `raw/google/search/<size>-<i>-<j>.json`.
 * - **Find** (Text Search Pro): an OSM place the grid did not match, by its name, in a
 *   small box around it (`raw/google/find/<osmId>.json`).
 * - **Details** (Place Details Enterprise): hours, phone, website, rating, price, only
 *   for places that lack one of them (`raw/google/details/<placeId>.json`).
 * - **Photos** (Place Photos): the first photo of a place, at `photoOriginalWidth`
 *   (`raw/google/photos/<placeId>-<n>.jpg`, its author in `.json`).
 *
 * Each call asks only for the fields of the SKU it is billed as (`GOOGLE_PRICES`).
 */
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PLACES_IMPORT } from '../../src/data/places';
import type { GooglePeriod } from '../../src/world/openingHours';
import { Refused, type Calls } from './calls';
import type { BBox } from './osm';
import { imageSize } from './photos';

const API = 'https://places.googleapis.com/v1';
const KEY_PARAMETER = '/poligona/google-places-key';
/** Nearby and Text Search Pro: nothing of a dearer SKU. */
const SEARCH_FIELDS = ['id', 'displayName', 'location', 'types', 'primaryType', 'photos', 'businessStatus', 'shortFormattedAddress'];
/** Place Details Enterprise: nothing of Enterprise + Atmosphere (that is dearer). */
const DETAILS_FIELDS = ['id', 'regularOpeningHours', 'nationalPhoneNumber', 'websiteUri', 'rating', 'userRatingCount', 'priceLevel'];

export interface GooglePhoto {
  name: string;
  widthPx: number;
  heightPx: number;
  authorAttributions?: { displayName?: string; uri?: string }[];
}

export interface GooglePlace {
  id: string;
  displayName?: { text: string; languageCode?: string };
  location: { latitude: number; longitude: number };
  types?: string[];
  primaryType?: string;
  photos?: GooglePhoto[];
  businessStatus?: string;
  shortFormattedAddress?: string;
}

export interface GoogleDetails {
  id: string;
  regularOpeningHours?: { periods?: GooglePeriod[]; weekdayDescriptions?: string[] };
  nationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
}

/** The key, from the environment or from Parameter Store (the instance's role reads it). */
export function placesKey(): string {
  if (process.env.GOOGLE_PLACES_KEY) return process.env.GOOGLE_PLACES_KEY;
  const out = execFileSync('aws', ['ssm', 'get-parameter', '--name', KEY_PARAMETER, '--with-decryption', '--query', 'Parameter.Value', '--output', 'text'], {
    encoding: 'utf8',
  }).trim();
  if (!out || out === 'None') throw new Error(`no Google Places key in ${KEY_PARAMETER}`);
  return out;
}

const M_PER_DEG_LAT = 111_320;

export interface Cell {
  size: number;
  i: number;
  j: number;
}

/** A cell's middle and the radius of the circle round it. */
export function cellCircle(b: BBox, c: Cell): { lat: number; lon: number; radius: number } {
  const mLon = M_PER_DEG_LAT * Math.cos(((b.south + b.north) / 2) * (Math.PI / 180));
  return {
    lat: b.south + ((c.j + 0.5) * c.size) / M_PER_DEG_LAT,
    lon: b.west + ((c.i + 0.5) * c.size) / mLon,
    radius: (c.size * Math.SQRT2) / 2,
  };
}

/** The top cells that cover the area. */
export function topCells(b: BBox, size: number): Cell[] {
  const mLon = M_PER_DEG_LAT * Math.cos(((b.south + b.north) / 2) * (Math.PI / 180));
  const w = (b.east - b.west) * mLon;
  const h = (b.north - b.south) * M_PER_DEG_LAT;
  const out: Cell[] = [];
  for (let i = 0; i < Math.ceil(w / size); i++) for (let j = 0; j < Math.ceil(h / size); j++) out.push({ size, i, j });
  return out;
}

export class Google {
  private key: string | null = null;

  constructor(private readonly calls: Calls) {}

  private headers(fields: string[], prefix: string): Record<string, string> {
    this.key ??= placesKey();
    return {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': this.key,
      'X-Goog-FieldMask': fields.map((f) => `${prefix}${f}`).join(','),
    };
  }

  /** Every place the grid finds; a run out of budget returns what it has. */
  async grid(b: BBox): Promise<GooglePlace[]> {
    const found = new Map<string, GooglePlace>();
    const queue = topCells(b, PLACES_IMPORT.gridMeters);
    while (queue.length) {
      const c = queue.shift()!;
      const at = cellCircle(b, c);
      const file = `google/search/${Math.round(c.size)}-${c.i}-${c.j}.json`;
      const res = await this.calls.json<{ places?: GooglePlace[] }>(file, 'google', 'nearby', (f) =>
        f(`${API}/places:searchNearby`, {
          method: 'POST',
          headers: this.headers(SEARCH_FIELDS, 'places.'),
          body: JSON.stringify({
            maxResultCount: 20,
            rankPreference: 'DISTANCE',
            languageCode: 'bg',
            locationRestriction: { circle: { center: { latitude: at.lat, longitude: at.lon }, radius: at.radius } },
          }),
        }),
      );
      if (!res) continue;
      const places = res.places ?? [];
      for (const p of places) found.set(p.id, p);
      if (places.length >= 20 && c.size / 2 >= PLACES_IMPORT.gridMinMeters) {
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) queue.push({ size: c.size / 2, i: c.i * 2 + di, j: c.j * 2 + dj });
      }
    }
    return [...found.values()];
  }

  /** Google's places with this name in a small box round a point (an OSM place the grid missed). */
  async find(osmId: string, name: string, lat: number, lon: number): Promise<GooglePlace[]> {
    const dLat = PLACES_IMPORT.findMeters / M_PER_DEG_LAT;
    const dLon = dLat / Math.cos(lat * (Math.PI / 180));
    const res = await this.calls.json<{ places?: GooglePlace[] }>(`google/find/${osmId}.json`, 'google', 'text', (f) =>
      f(`${API}/places:searchText`, {
        method: 'POST',
        headers: this.headers(SEARCH_FIELDS, 'places.'),
        body: JSON.stringify({
          textQuery: name,
          pageSize: 5,
          languageCode: 'bg',
          locationRestriction: {
            rectangle: { low: { latitude: lat - dLat, longitude: lon - dLon }, high: { latitude: lat + dLat, longitude: lon + dLon } },
          },
        }),
      }),
    );
    return res?.places ?? [];
  }

  /** What the grid's search does not give: kept, or asked (null when it may not be). */
  async details(placeId: string, refreshDays?: number): Promise<GoogleDetails | null> {
    try {
      return await this.calls.json<GoogleDetails>(
        `google/details/${placeId}.json`,
        'google',
        'details',
        (f) => f(`${API}/places/${encodeURIComponent(placeId)}?languageCode=bg`, { headers: this.headers(DETAILS_FIELDS, '') }),
        { maxDays: refreshDays },
      );
    } catch (e) {
      if (e instanceof Refused) return null; // a place Google no longer has
      throw e;
    }
  }

  /** The photo's original (as `photoOriginalWidth`), kept; the file name in raw/, or null. */
  async photo(placeId: string, n: number, photo: GooglePhoto): Promise<string | null> {
    const file = `google/photos/${placeId}-${n}.jpg`;
    if (this.calls.has(file)) return file;
    let uri: string | null = null;
    try {
      const meta = await this.calls.json<{ photoUri?: string }>(`google/photos/${placeId}-${n}.json`, 'google', 'photo', (f) =>
        f(`${API}/${photo.name}/media?maxWidthPx=${PLACES_IMPORT.photoOriginalWidth}&skipHttpRedirect=true`, {
          headers: { 'X-Goog-Api-Key': (this.key ??= placesKey()) },
        }),
      );
      uri = meta?.photoUri ?? null;
    } catch (e) {
      if (e instanceof Refused) return null;
      throw e;
    }
    if (!uri) return null;
    // the image itself comes from Google's content host and is not a billed call
    const bytes = await this.calls.download(uri);
    if (!bytes || !imageSize(bytes)) return null;
    await mkdir(dirname(this.calls.path(file)), { recursive: true });
    await writeFile(this.calls.path(file), bytes);
    return file;
  }
}
