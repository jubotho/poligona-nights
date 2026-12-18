import { isOpenAt } from './openingHours';
import type { WeekHours } from './openingHours';
import type { Landmark } from './OsmParser';
import type { PlaceRecord } from './placeRecord';

/**
 * What the game may tell of a real place beyond the map, from the places store (its
 * Bulgarian name, hours, phone, address, a photo): plain data, so a job that names it
 * can be saved or sent.
 */
export interface PlaceFact {
  /** The store's id: OSM's `n123` / `w123`, the same as the map's place. */
  id: string;
  /** In Bulgarian. */
  name: string;
  hours: WeekHours | null;
  phone: string | null;
  /** Street and number, as the player reads them. */
  address: string | null;
  /** Its first photo, served by our server, and who took it. */
  photo: { small: string; large: string; author: string } | null;
  /** The chain it is a branch of (`Lidl`), and the chain's logo, served by our server. */
  brand: string | null;
  logo: { src: string; author: string } | null;
  /** What it cooks, as OSM tags it (`pizza`, `sushi`, `kebab`…). */
  cuisine: string[];
}

/**
 * Where the game finds what is known of a mapped place. Asked while the game steps, so
 * it answers at once: the game server reads the store on its own disk (server/placeFacts.ts);
 * a game without a store has none (`Places.facts` null) and knows only the map.
 */
export interface PlaceFacts {
  get(id: string): PlaceFact | null;
}

/** A mapped place's id in the store: blocks and named buildings are OSM ways, every other place a node. */
export function landmarkRef(l: Pick<Landmark, 'id' | 'kind'>): string {
  return `${l.kind === 'block' || l.kind === 'building' ? 'w' : 'n'}${l.id}`;
}

/** The part of a store record the game keeps. */
export function factOf(r: PlaceRecord): PlaceFact {
  const street = r.street && r.houseNumber ? `${r.street} ${r.houseNumber}` : null;
  const p = r.photos[0];
  return {
    id: r.id,
    name: r.name,
    hours: r.closed ? null : r.hours,
    phone: r.phone,
    address: street ?? r.address,
    photo: p ? { small: p.small, large: p.large, author: p.author } : null,
    brand: r.brand,
    logo: r.logo ? { src: r.logo.src, author: r.logo.author } : null,
    cuisine: r.cuisine ?? [],
  };
}

/** A moment of the game's week: the day (0 = Monday) and the minute past its midnight. */
export interface WeekTime {
  day: number;
  minute: number;
}

const DAY_MIN = 1440;

/** Open at `t` by its hours, closed by them, or nobody says. */
export function openAt(f: PlaceFact | null | undefined, t: WeekTime): 'open' | 'closed' | 'unknown' {
  if (!f?.hours) return 'unknown';
  return isOpenAt(f.hours, t.day, t.minute) ? 'open' : 'closed';
}

/**
 * When the place, open at `t`, closes, as the clock reads (`23:00`); null when it is not
 * open then, nobody says, or it never closes that night (open round the clock).
 */
export function closesAt(f: PlaceFact | null | undefined, t: WeekTime): string | null {
  const h = f?.hours;
  if (!h) return null;
  const d = ((t.day % 7) + 7) % 7;
  let end = h[d]!.find(([a, b]) => t.minute >= a && t.minute < b)?.[1];
  // still open from the day before, past its midnight
  if (end === undefined) {
    const prev = h[(d + 6) % 7]!.find(([, b]) => b > DAY_MIN && t.minute + DAY_MIN < b)?.[1];
    if (prev !== undefined) end = prev - DAY_MIN;
  }
  if (end === undefined) return null;
  // runs on into the next day's own hours: it does not close tonight
  if (end >= DAY_MIN && h[(d + 1) % 7]!.some(([a]) => a === 0)) return null;
  const m = end % DAY_MIN;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
