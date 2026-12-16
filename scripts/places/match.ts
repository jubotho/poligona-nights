/**
 * OSM ↔ Google: one place when they are of one kind group (an OSM kind's `group` in
 * `PLACE_KINDS`, Google's types in `GOOGLE_GROUPS`), within
 * `matchMeters`, and their names agree once both are read in Bulgarian and boiled down
 * (`normalName`), or Google's name holds OSM's brand. A name that is the other's, or
 * begins with it ("Институт по микробиология" / "… „Стефан Ангелов“ – БАН"), is one place
 * within `matchMeters` whatever the kinds say (each side types a place its own way), and
 * an equal name of one kind group within `reviewMeters`. Pairs that nearly agree (names
 * agree but the kinds or the distance do not quite, or names only half agree) go to a
 * review list, not into the store. Each place is matched at most once, nearest first.
 */
import { PLACE_KINDS } from '../../src/data/placeKinds';
import { BRAND_NAMES, GOOGLE_GROUPS, PLACES_IMPORT } from '../../src/data/places';
import { normalName } from '../../src/world/translit';
import type { GooglePlace } from './google';
import type { OsmPlace } from './osm';

/** A kind no `PLACE_KINDS` entry names takes the group of the key it came from. */
const KEY_GROUP: Record<string, string> = { shop: 'shop', office: 'office', healthcare: 'health', craft: 'service', tourism: 'sight', leisure: 'leisure' };
const NO_MATCH = new Set(['area', 'other']);

/** The kind group of an OSM place, or null (blocks, buildings, areas). */
export function osmGroup(kind: string, kindKey: string): string | null {
  const g = PLACE_KINDS[kind]?.group ?? KEY_GROUP[kindKey] ?? null;
  return g && !NO_MATCH.has(g) ? g : null;
}

/** The groups a Google place's types fall in. */
export function googleGroups(types: string[] = []): Set<string> {
  return new Set(Object.entries(GOOGLE_GROUPS).filter(([, ts]) => ts.some((t) => types.includes(t))).map(([g]) => g));
}

/** Metres between two points (equirectangular: the area is a few kilometres). */
export function metres(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const k = Math.PI / 180;
  const x = (bLon - aLon) * k * Math.cos(((aLat + bLat) / 2) * k);
  const y = (bLat - aLat) * k;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

const norm = (s: string | undefined): string => (s ? normalName(s, BRAND_NAMES) : '');

function words(s: string): Set<string> {
  return new Set(s.split(' ').filter((w) => w.length > 1));
}

/**
 * How two names relate: 4 they are one, 3 one begins with the other (whole words),
 * 2 one holds the other (or Google's holds OSM's brand), 1 half their words are shared, 0 not.
 */
export function nameAgreement(osm: { name?: string; brand?: string }, google: string): 0 | 1 | 2 | 3 | 4 {
  const a = norm(osm.name);
  const g = norm(google);
  const b = norm(osm.brand);
  if (!g) return 0;
  if (a && (a === g || a.replaceAll(' ', '') === g.replaceAll(' ', ''))) return 4;
  if (a && Math.min(a.length, g.length) >= 4 && (g.startsWith(`${a} `) || a.startsWith(`${g} `))) return 3;
  if (a && (a === g || (Math.min(a.length, g.length) >= 4 && (g.includes(a) || a.includes(g))))) return 2;
  if (b && b.length >= 2 && (g === b || (b.length >= 3 && ` ${g} `.includes(` ${b} `)))) return 2;
  if (!a) return 0;
  const wa = words(a);
  const wg = words(g);
  const shared = [...wa].filter((w) => wg.has(w)).length;
  return shared && shared / Math.min(wa.size, wg.size) >= 0.5 ? 1 : 0;
}

export interface Review {
  osm: string;
  google: string;
  osmName: string;
  googleName: string;
  metres: number;
  why: string;
}

export interface Matches {
  /** OSM id → Google place id. */
  pairs: Map<string, string>;
  review: Review[];
}

export function matchPlaces(osm: OsmPlace[], google: GooglePlace[]): Matches {
  const sure: { o: OsmPlace; g: GooglePlace; d: number }[] = [];
  const unsure: { o: OsmPlace; g: GooglePlace; d: number; why: string }[] = [];
  // a coarse grid of Google's places, so each OSM place looks only at its neighbours
  const cell = (lat: number, lon: number): string => `${Math.floor(lat * 1000)}:${Math.floor(lon * 1000)}`;
  const near = new Map<string, GooglePlace[]>();
  for (const g of google) {
    const k = cell(g.location.latitude, g.location.longitude);
    if (!near.has(k)) near.set(k, []);
    near.get(k)!.push(g);
  }
  for (const o of osm) {
    const group = osmGroup(o.kind, o.kindKey);
    if (!group || !(o.tags.name || o.tags.brand)) continue;
    const la = Math.floor(o.lat * 1000);
    const lo = Math.floor(o.lon * 1000);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const g of near.get(`${la + i}:${lo + j}`) ?? []) {
          const d = metres(o.lat, o.lon, g.location.latitude, g.location.longitude);
          if (d > PLACES_IMPORT.reviewMeters) continue;
          const names = nameAgreement(o.tags, g.displayName?.text ?? '');
          if (!names) continue;
          const sameGroup = googleGroups(g.types).has(group);
          const close = d <= PLACES_IMPORT.matchMeters;
          if ((names >= 2 && sameGroup && close) || (names >= 3 && close) || (names === 4 && sameGroup)) sure.push({ o, g, d });
          else if (names >= 2 && (sameGroup || close))
            unsure.push({ o, g, d, why: sameGroup ? 'names agree, further than the match distance' : 'names agree, kinds differ' });
          else if (names === 1 && sameGroup && d <= PLACES_IMPORT.matchMeters) unsure.push({ o, g, d, why: 'names half agree' });
        }
      }
    }
  }
  const pairs = new Map<string, string>();
  const taken = new Set<string>();
  for (const s of sure.sort((a, b) => a.d - b.d)) {
    if (pairs.has(s.o.id) || taken.has(s.g.id)) continue;
    pairs.set(s.o.id, s.g.id);
    taken.add(s.g.id);
  }
  const review: Review[] = [];
  const seen = new Set<string>();
  for (const u of unsure.sort((a, b) => a.d - b.d)) {
    if (pairs.has(u.o.id) || taken.has(u.g.id) || seen.has(u.o.id)) continue;
    seen.add(u.o.id);
    review.push({ osm: u.o.id, google: u.g.id, osmName: u.o.tags.name ?? u.o.tags.brand ?? '', googleName: u.g.displayName?.text ?? '', metres: Math.round(u.d), why: u.why });
  }
  return { pairs, review };
}
