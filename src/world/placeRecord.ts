import type { WeekHours } from './openingHours';

/**
 * One real place as the places store keeps it (scripts/places/ writes it, server/places.ts
 * serves it at `/api/places/...`). Positions are game metres from the world origin of
 * `src/data/mapArea.json` (X east, Y south), like `project()` divided by `PX_PER_METER`.
 */
export interface PlaceRecord {
  /** OSM `n123` / `w123` / `r123`, or `g<placeId>` for a place only Google knows. */
  id: string;
  /** The OSM value that gives the kind (`pharmacy`, `bakery`, `block`, …). */
  kind: string;
  /** The OSM key it came from (`amenity`, `shop`, …; `google` for Google's own). */
  kindKey: string;
  /** The kind in Bulgarian (`аптека`). */
  kindWord: string;
  /** The kind group it matched Google in (`food`, `shop`, `health`, …), or null. */
  group: string | null;
  /** In Bulgarian: as mapped, or read from the Latin. */
  name: string;
  /** As the source wrote it. */
  nameOriginal: string;
  brand: string | null;
  operator: string | null;
  cuisine: string[];
  street: string | null;
  houseNumber: string | null;
  level: string | null;
  /** Google's short address, when Google knows the place. */
  address: string | null;
  x: number;
  y: number;
  lat: number;
  lon: number;
  /** The week's hours (`world/openingHours.ts`), or null when no source says. */
  hours: WeekHours | null;
  /** The hours as the source wrote them. */
  hoursText: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  /** Google's stars (1–5) and how many people gave them. */
  rating: number | null;
  ratings: number | null;
  /** Google's price level, 0 (free) to 4. */
  price: number | null;
  summary: string | null;
  /** 'permanently' / 'temporarily' when Google says the place is closed. */
  closed: string | null;
  photos: PlacePhoto[];
  /** The chain's logo, for a branch of one OSM names (`brand:wikidata`); null otherwise. */
  logo: PlaceLogo | null;
  /** Where it came from: `osm`, `google`, `commons`. */
  sources: string[];
  googleId: string | null;
  /** Every OSM tag, as mapped. */
  tags: Record<string, string>;
  /** When the record was built (ISO date). */
  updated: string;
}

export interface PlaceLogo {
  /** Served path, `/photos/logo-<Wikidata id>-256.webp`, transparent where the logo is. */
  src: string;
  width: number;
  height: number;
  /** The brand's Wikidata item. */
  brand: string;
  author: string;
}

export interface PlacePhoto {
  /** Served paths, `/photos/<id>-<n>-<width>.webp`, small (320) and large (1024). */
  small: string;
  large: string;
  /** The original's size. */
  width: number;
  height: number;
  /** Who took it, as the source names them. */
  author: string;
  source: 'google' | 'commons';
}
