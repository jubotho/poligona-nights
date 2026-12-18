import type { GarageCar } from '../game/Garage';
import type { SavedPlace } from '../game/Whereabouts';

const KEY = 'poligona-nights-save-v1';
/**
 * A save of no name (from before names had PINs) put aside when this browser came in under a
 * name the server already knew: kept for a name new to the server, never overwritten.
 */
const ASIDE = 'poligona-nights-save-aside';

/**
 * What a player has done, counted where the world is stepped (`game/Tally.ts`, which says
 * what each key means). Generic, so a new count is a new key and never a new field: an
 * achievement names its key.
 */
export interface SaveStats {
  /** Sums by key: metres, seconds, times, money (`walk`, `drive.kind.bike`, `taken`…). */
  n: Record<string, number>;
  /** The best ever by key: top speeds (km/h), most stars, the highest flight (m), the longest wheelie (s). */
  best: Record<string, number>;
  /** What was come to, by kind (`district`: neighbourhood ids, `street`: street names), in the order first come to. */
  seen: Record<string, string[]>;
}

export interface SaveData {
  version: 1;
  cash: number;
  completedQuests: string[];
  flags: Record<string, string | number | boolean>;
  stats: SaveStats;
  /** The hour of the day (0–24); older saves have none. */
  hour?: number;
  /** Midnights passed (the clock's `day`). */
  day?: number;
  muted: boolean;
  /** The cars the player bought, where they were left. */
  garage: GarageCar[];
  /**
   * Whose progress it is: the name played under in the shared world. A browser brings its
   * save only to a name of its own (or a save of no name, from before), never to another
   * player's on the same device.
   */
  name?: string;
  /** The achievement the player goes by (its name under theirs), one they earned; none: no title. */
  title?: string;
  /** Where they were (`game/Whereabouts.ts`): they come back there. */
  place?: SavedPlace;
  savedAt: number;
}

export function emptyStats(): SaveStats {
  return { n: {}, best: {}, seen: {} };
}

/** The counters of saves from before the generic ones, and the keys they became. */
const OLD_STATS: Record<string, string> = {
  vehiclesStolen: 'taken', missionsCompleted: 'missions', jobsCompleted: 'jobs', distanceDriven: 'drive',
  timesWipedOut: 'hospital', timesArrested: 'arrested', playTime: 'time', cashEarned: 'cash',
};

/**
 * At most so many keys, and names (as characters), a save may bring: a save may come from
 * anyone's browser, and the largest must still go to the server whole on joining (under
 * `NET.maxMessage`).
 */
const MOST_KEYS = 800;
/** Bests are few (`STAT_KEYS.best`). */
const MOST_BESTS = 50;
const KEY_LENGTH = 60;
const NAME_LENGTH = 40;
const SEEN_BYTES = 110_000;

/** Bytes `x` takes in UTF-8 (as the line carries it), with its quotes and comma. */
function bytesOf(x: string): number {
  let n = 3;
  for (let i = 0; i < x.length; i++) n += x.charCodeAt(i) < 0x80 ? 1 : x.charCodeAt(i) < 0x800 ? 2 : 3;
  return n;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // private mode / blocked storage
  }
}

const plain = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o);

/** Only flags of the kinds a quest sets (a save may come from anyone's browser). */
function cleanFlags(raw: unknown): SaveData['flags'] {
  const out: SaveData['flags'] = {};
  if (!plain(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 500)) {
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 200)) out[k] = v;
  }
  return out;
}

/** Keys of finite numbers, none negative. */
function cleanCounts(raw: unknown, most: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!plain(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, most)) {
    if (k.length <= KEY_LENGTH && typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/** The counters, each a finite number; a save from before them has its old fields moved over. */
export function cleanStats(raw: unknown): SaveStats {
  const out = emptyStats();
  if (!plain(raw)) return out;
  out.n = cleanCounts(raw.n, MOST_KEYS);
  out.best = cleanCounts(raw.best, MOST_BESTS);
  if (plain(raw.seen)) {
    let bytes = 0;
    // the streets last: if anything is cut it is they, never the achievements (paid again) or the sights
    const kinds = Object.entries(raw.seen).slice(0, 20).sort(([a], [b]) => Number(a === 'street') - Number(b === 'street'));
    for (const [k, list] of kinds) {
      if (k.length > KEY_LENGTH || !Array.isArray(list)) continue;
      const names = new Set<string>();
      for (const x of list) {
        if (typeof x !== 'string' || x.length === 0 || x.length > NAME_LENGTH || names.has(x)) continue;
        bytes += bytesOf(x);
        if (bytes > SEEN_BYTES) break;
        names.add(x);
      }
      out.seen[k] = [...names];
    }
  }
  for (const [old, key] of Object.entries(OLD_STATS)) {
    const v = raw[old];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out.n[key] = (out.n[key] ?? 0) + v;
  }
  return out;
}

/** A place a save says the player was: numbers, and a car named by short words; else none. */
function placeIn(raw: unknown): { place?: SavedPlace } {
  const p = raw as Partial<SavedPlace> | null;
  if (!p || typeof p !== 'object' || ![p.x, p.y, p.angle].every((n) => typeof n === 'number' && Number.isFinite(n))) return {};
  const place: SavedPlace = { x: p.x!, y: p.y!, angle: p.angle! };
  const c = p.car as Partial<NonNullable<SavedPlace['car']>> | undefined;
  if (c && typeof c === 'object' && typeof c.vehicle === 'string' && c.vehicle.length <= KEY_LENGTH && typeof c.color === 'string' && c.color.length <= 32)
    place.car = { vehicle: c.vehicle, color: c.color };
  return { place };
}

/** A save read back (from this browser, or sent to the game server): null when it is not one. */
export function parseSave(raw: unknown): SaveData | null {
  const data = raw as Partial<SaveData> | null;
  if (!data || typeof data !== 'object' || data.version !== 1 || typeof data.cash !== 'number' || !Number.isFinite(data.cash)) return null;
  return {
        version: 1,
        cash: data.cash,
        completedQuests: Array.isArray(data.completedQuests) ? data.completedQuests : [],
        flags: cleanFlags(data.flags),
        stats: cleanStats(data.stats),
        ...(typeof data.hour === 'number' && Number.isFinite(data.hour) ? { hour: data.hour } : {}),
        ...(typeof data.day === 'number' && Number.isFinite(data.day) ? { day: data.day } : {}),
        muted: !!data.muted,
        garage: Array.isArray(data.garage) ? data.garage : [],
        ...(typeof data.name === 'string' && data.name ? { name: data.name } : {}),
        ...(typeof data.title === 'string' && data.title && data.title.length <= KEY_LENGTH ? { title: data.title } : {}),
        ...placeIn(data.place),
        savedAt: typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : 0,
  };
}

/** localStorage persistence of progress: cash, completed quests, stats. */
export const SaveSystem = {
  load(): SaveData | null {
    try {
      const raw = storage()?.getItem(KEY);
      return raw ? parseSave(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },
  save(data: Omit<SaveData, 'version' | 'savedAt'>): boolean {
    try {
      storage()?.setItem(KEY, JSON.stringify({ ...data, version: 1, savedAt: Date.now() } satisfies SaveData));
      return true;
    } catch {
      return false;
    }
  },
  exists(): boolean {
    return this.load() !== null;
  },
  /** The save put aside (`ASIDE`), if any. */
  aside(): SaveData | null {
    try {
      const raw = storage()?.getItem(ASIDE);
      return raw ? parseSave(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },
  /** Puts `save` aside, unless one is already (the first is the one from before). */
  putAside(save: SaveData): void {
    try {
      if (!storage()?.getItem(ASIDE)) storage()?.setItem(ASIDE, JSON.stringify(save));
    } catch {
      /* storage blocked */
    }
  },
  /** The save put aside went to a new name. */
  dropAside(): void {
    try {
      storage()?.removeItem(ASIDE);
    } catch {
      /* ignore */
    }
  },
  clear(): void {
    try {
      storage()?.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};
