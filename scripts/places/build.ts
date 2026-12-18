/**
 * The store's records from what the sources said: OSM is the base (its kind, name,
 * address and tags win), a matched Google place adds what OSM lacks, a place only
 * Google knows becomes a record of its own (`g<placeId>`).
 */
import { PLACE_KINDS } from '../../src/data/placeKinds';
import { BRAND_NAMES, GOOGLE_BROAD_TYPES, GOOGLE_KINDS, GOOGLE_SKIP_TYPES, NAME_KINDS, READING } from '../../src/data/places';
import { PX_PER_METER, project } from '../../src/world/GeoProjection';
import { formatHours, fromGooglePeriods, parseOsmHours, type WeekHours } from '../../src/world/openingHours';
import type { PlaceLogo, PlacePhoto, PlaceRecord } from '../../src/world/placeRecord';
import { hasCyrillic, hasLatin, toBulgarian } from '../../src/world/translit';
import type { GoogleDetails, GooglePlace } from './google';
import { googleGroups, osmGroup, type Matches } from './match';
import type { BBox, OsmPlace } from './osm';

/** The kind in Bulgarian; blocks, named buildings and nameless places have none (their name says it). */
export const kindWord = (kind: string): string => PLACE_KINDS[kind]?.word ?? '';

export interface BuildInput {
  bbox: BBox;
  osm: OsmPlace[];
  google: Map<string, GooglePlace>;
  matches: Matches;
  details: Map<string, GoogleDetails>;
  /** Photos by record id. */
  photos: Map<string, PlacePhoto[]>;
  /** Chains' logos by their brand's Wikidata item. */
  logos?: Map<string, PlaceLogo>;
  updated: string;
}

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};
const CLOSED: Record<string, string> = { CLOSED_PERMANENTLY: 'permanently', CLOSED_TEMPORARILY: 'temporarily' };
const SKIP = new Set(GOOGLE_SKIP_TYPES);
const BROAD = new Set(GOOGLE_BROAD_TYPES);

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r7 = (n: number): number => Math.round(n * 1e7) / 1e7;

function at(lat: number, lon: number): { x: number; y: number; lat: number; lon: number } {
  const p = project(lat, lon);
  return { x: r1(p.x / PX_PER_METER), y: r1(p.y / PX_PER_METER), lat: r7(lat), lon: r7(lon) };
}

/** A name in Bulgarian: as mapped in Bulgarian, else read from the Latin. */
export function bulgarianName(original: string, bg?: string): string {
  if (bg?.trim()) return bg.trim();
  return toBulgarian(original, BRAND_NAMES);
}

/** The OSM kind a place only Google knows is taken for; null when it is not a place. */
export function googleKind(g: GooglePlace): string | null {
  if (g.primaryType && SKIP.has(g.primaryType)) return null;
  const types = [g.primaryType, ...(g.types ?? [])].filter((t): t is string => !!t);
  if (types.length && types.every((t) => SKIP.has(t) || t === 'point_of_interest' || t === 'establishment')) {
    return types.some((t) => SKIP.has(t)) ? null : (kindByName(g.displayName?.text ?? '') ?? 'place');
  }
  // the narrowest type Google gives, the broad ones only when there is nothing else
  for (const t of types) if (GOOGLE_KINDS[t] && !BROAD.has(t)) return GOOGLE_KINDS[t];
  for (const t of types) if (GOOGLE_KINDS[t]) return GOOGLE_KINDS[t];
  return kindByName(g.displayName?.text ?? '') ?? 'place';
}

const NAME_STARTS = Object.keys(NAME_KINDS).sort((a, b) => b.length - a.length);
const LEGAL_FORMS = new Set([...READING.legalForms, 'eood', 'ood', 'ead', 'jsc', 'gmbh', 'inc']);

/** The kind a name says (`NAME_KINDS`): how it begins, read in Bulgarian, or a legal form in it. */
export function kindByName(name: string): string | null {
  const said = ` ${toBulgarian(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const start = NAME_STARTS.find((w) => said.startsWith(` ${w}`));
  if (start) return NAME_KINDS[start]!;
  const words = new Set([...said.split(' '), ...name.toLowerCase().split(/[^\p{L}]+/u)]);
  return [...LEGAL_FORMS].some((f) => words.has(f)) ? 'company' : null;
}

const inside = (b: BBox, lat: number, lon: number): boolean => lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;

function googleHours(d: GoogleDetails | undefined): WeekHours | null {
  return fromGooglePeriods(d?.regularOpeningHours?.periods);
}

export function buildRecords(input: BuildInput): PlaceRecord[] {
  const { matches, google, details, photos, updated } = input;
  const out: PlaceRecord[] = [];
  const used = new Set<string>([...matches.pairs.values(), ...matches.review.map((r) => r.google)]);
  for (const o of input.osm) {
    if (!inside(input.bbox, o.lat, o.lon)) continue;
    const t = o.tags;
    const gid = matches.pairs.get(o.id) ?? null;
    const g = gid ? google.get(gid) : undefined;
    const d = gid ? details.get(gid) : undefined;
    const original = t.name ?? t.brand ?? t.operator ?? o.label ?? '';
    // a Latin name OSM has no Bulgarian for: Google's, when it gives it in Cyrillic
    const gName = g?.displayName?.text;
    const bg = t['name:bg'] ?? (hasLatin(original) && !hasCyrillic(original) && gName && hasCyrillic(gName) && !hasLatin(gName) ? gName : undefined);
    const osmHours = parseOsmHours(t.opening_hours);
    const gHours = googleHours(d);
    const hours = osmHours ?? gHours;
    const sources = ['osm'];
    if (g) sources.push('google');
    const ph = photos.get(o.id) ?? [];
    if (ph.some((p) => p.source === 'commons')) sources.push('commons');
    out.push({
      id: o.id,
      kind: o.kind,
      kindKey: o.kindKey,
      kindWord: kindWord(o.kind),
      group: osmGroup(o.kind, o.kindKey),
      name: bulgarianName(original, bg),
      nameOriginal: original,
      brand: t.brand ?? null,
      operator: t.operator ?? null,
      cuisine: t.cuisine ? t.cuisine.split(';').map((c) => c.trim()).filter(Boolean) : [],
      street: t['addr:street'] ?? null,
      houseNumber: t['addr:housenumber'] ?? null,
      level: t.level ?? null,
      address: g?.shortFormattedAddress ?? null,
      ...at(o.lat, o.lon),
      hours,
      hoursText: osmHours ? t.opening_hours : gHours ? formatHours(gHours) : (t.opening_hours ?? null),
      phone: t.phone ?? t['contact:phone'] ?? d?.nationalPhoneNumber ?? null,
      website: t.website ?? t['contact:website'] ?? d?.websiteUri ?? null,
      email: t.email ?? t['contact:email'] ?? null,
      rating: d?.rating ?? null,
      ratings: d?.userRatingCount ?? null,
      price: d?.priceLevel ? (PRICE[d.priceLevel] ?? null) : null,
      summary: t.description ?? null,
      closed: (g?.businessStatus && CLOSED[g.businessStatus]) || null,
      photos: ph,
      logo: input.logos?.get(t['brand:wikidata'] ?? '') ?? null,
      sources,
      googleId: gid,
      tags: t,
      updated,
    });
  }
  for (const g of google.values()) {
    if (used.has(g.id) || g.businessStatus === 'CLOSED_PERMANENTLY') continue;
    const name = g.displayName?.text?.trim();
    const kind = googleKind(g);
    if (!name || !kind || !inside(input.bbox, g.location.latitude, g.location.longitude)) continue;
    const id = `g${g.id}`;
    const d = details.get(g.id);
    const hours = googleHours(d);
    out.push({
      id,
      kind,
      kindKey: 'google',
      kindWord: kindWord(kind),
      group: osmGroup(kind, 'google') ?? [...googleGroups([g.primaryType ?? '', ...(g.types ?? [])])][0] ?? null,
      name: bulgarianName(name),
      nameOriginal: name,
      brand: null,
      operator: null,
      cuisine: [],
      street: null,
      houseNumber: null,
      level: null,
      address: g.shortFormattedAddress ?? null,
      ...at(g.location.latitude, g.location.longitude),
      hours,
      hoursText: hours ? formatHours(hours) : null,
      phone: d?.nationalPhoneNumber ?? null,
      website: d?.websiteUri ?? null,
      email: null,
      rating: d?.rating ?? null,
      ratings: d?.userRatingCount ?? null,
      price: d?.priceLevel ? (PRICE[d.priceLevel] ?? null) : null,
      summary: null,
      closed: (g.businessStatus && CLOSED[g.businessStatus]) || null,
      photos: photos.get(id) ?? [],
      logo: null,
      sources: ['google'],
      googleId: g.id,
      tags: {},
      updated,
    });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Does this record still lack something a Google details call would give? */
export function lacksDetails(o: OsmPlace | null): boolean {
  if (!o) return true;
  const t = o.tags;
  return !parseOsmHours(t.opening_hours) || !(t.phone ?? t['contact:phone']) || !(t.website ?? t['contact:website']);
}
