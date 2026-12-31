import { DECKS } from '../data/decks';
import type { GarageCar } from '../game/Garage';
import type { SavedHome } from '../game/Home';
import type { SavedPlace } from '../game/Whereabouts';

const KEY = 'poligona-nights-save-v1';

/** The version every save is written in. How to raise it: *The save's version* in `docs/architecture/conventions.md`. */
export const SAVE_VERSION = 1;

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
  version: typeof SAVE_VERSION;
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
  /** Their home (`game/Home.ts`): the money in its safe; none while it is empty. */
  home?: SavedHome;
  /** Whose progress it is: the name played under in the shared world (the game server's copy is the one that counts). */
  name?: string;
  /** The title the player goes by (its name under theirs): one for a whole tab of achievements, or one given to them; none: no title. */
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
 * At most so many keys, and names (as characters), a save may hold: the largest must still
 * be kept whole in one row of the players' store (under `PLAYERS.saveBytes`).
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

/** Lists of names by kind, each name once, all of them within `SEEN_BYTES`. */
function cleanSeen(raw: unknown): SaveStats['seen'] {
  const out: SaveStats['seen'] = {};
  if (!plain(raw)) return out;
  let bytes = 0;
  // the streets last: if anything is cut it is they, never the achievements (paid again) or the sights
  const kinds = Object.entries(raw).slice(0, 20).sort(([a], [b]) => Number(a === 'street') - Number(b === 'street'));
  for (const [k, list] of kinds) {
    if (k.length > KEY_LENGTH || !Array.isArray(list)) continue;
    const names = new Set<string>();
    for (const x of list) {
      if (typeof x !== 'string' || x.length === 0 || x.length > NAME_LENGTH || names.has(x)) continue;
      bytes += bytesOf(x);
      if (bytes > SEEN_BYTES) break;
      names.add(x);
    }
    out[k] = [...names];
  }
  return out;
}

/**
 * The old counters of `raw` (`OLD_STATS`) added to the clean counts `n`. They came within
 * version 1, so no version tells them apart. After the cleaning, never before it: they are
 * then not cut by `MOST_KEYS`, nor added to a count that is not a number.
 */
function migrateOldStats(raw: Record<string, unknown>, n: SaveStats['n']): void {
  for (const [old, key] of Object.entries(OLD_STATS)) {
    const v = raw[old];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) n[key] = (n[key] ?? 0) + v;
  }
}

/** The counters, each a finite number, with those of a save from before them moved over. */
export function cleanStats(raw: unknown): SaveStats {
  if (!plain(raw)) return emptyStats();
  const out: SaveStats = { n: cleanCounts(raw.n, MOST_KEYS), best: cleanCounts(raw.best, MOST_BESTS), seen: cleanSeen(raw.seen) };
  migrateOldStats(raw, out.n);
  return out;
}

/** A place a save says the player was: numbers, and a car named by short words; else none. */
function placeIn(raw: unknown): { place?: SavedPlace } {
  const p = raw as Partial<SavedPlace> | null;
  if (!p || typeof p !== 'object' || ![p.x, p.y, p.angle].every((n) => typeof n === 'number' && Number.isFinite(n))) return {};
  const place: SavedPlace = { x: p.x!, y: p.y!, angle: p.angle! };
  if (typeof p.level === 'number' && Number.isInteger(p.level) && p.level > 0 && p.level <= DECKS.top) place.level = p.level;
  const c = p.car as Partial<NonNullable<SavedPlace['car']>> | undefined;
  if (c && typeof c === 'object' && typeof c.vehicle === 'string' && c.vehicle.length <= KEY_LENGTH && typeof c.color === 'string' && c.color.length <= 32)
    place.car = { vehicle: c.vehicle, color: c.color };
  return { place };
}

/** A home a save holds: a safe with money in it; else none. */
function homeIn(raw: unknown): { home?: SavedHome } {
  if (!plain(raw) || typeof raw.safe !== 'number' || !Number.isFinite(raw.safe) || raw.safe < 1) return {};
  return { home: { safe: Math.round(raw.safe) } };
}

/** A save as it was read, of a version we know, nothing in it checked yet. */
type RawSave = Record<string, unknown>;

/**
 * What makes a save of one version into one of the next, by the version it starts from.
 * None yet: 1 is the first. It runs before the cleaning, so it trusts nothing it reads.
 */
const MIGRATIONS: Readonly<Partial<Record<number, (save: RawSave) => RawSave>>> = {};

/** The version `raw` says it is, null when it is no save or of a version this build does not know. */
function versionOf(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const { version } = raw as RawSave;
  if (typeof version !== 'number') return null;
  return version === SAVE_VERSION || Object.hasOwn(MIGRATIONS, version) ? version : null;
}

/** A save of version `from` brought to `SAVE_VERSION`, one version at a time. */
function migrate(raw: RawSave, from: number): RawSave | null {
  let save = raw;
  for (let v = from; v < SAVE_VERSION; v++) {
    const next = MIGRATIONS[v];
    if (!next) return null;
    save = next(save);
  }
  return save;
}

/**
 * Only what a save may hold, or null without its cash. The order of the keys is part of it:
 * the game server tells by the JSON whether progress changed (`digest` in `server/players.ts`).
 */
function cleanSave(data: RawSave): SaveData | null {
  if (typeof data.cash !== 'number' || !Number.isFinite(data.cash)) return null;
  return {
    version: SAVE_VERSION,
    cash: data.cash,
    completedQuests: Array.isArray(data.completedQuests) ? data.completedQuests : [],
    flags: cleanFlags(data.flags),
    stats: cleanStats(data.stats),
    ...(typeof data.hour === 'number' && Number.isFinite(data.hour) ? { hour: data.hour } : {}),
    ...(typeof data.day === 'number' && Number.isFinite(data.day) ? { day: data.day } : {}),
    muted: !!data.muted,
    garage: Array.isArray(data.garage) ? data.garage : [],
    ...homeIn(data.home),
    ...(typeof data.name === 'string' && data.name ? { name: data.name } : {}),
    ...(typeof data.title === 'string' && data.title && data.title.length <= KEY_LENGTH ? { title: data.title } : {}),
    ...placeIn(data.place),
    savedAt: typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : 0,
  };
}

/** A save read back (from this browser, or sent to the game server): null when it is not one. */
export function parseSave(raw: unknown): SaveData | null {
  const version = versionOf(raw);
  if (version === null) return null;
  const migrated = migrate(raw as RawSave, version);
  return migrated && cleanSave(migrated);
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
      storage()?.setItem(KEY, JSON.stringify({ ...data, version: SAVE_VERSION, savedAt: Date.now() } satisfies SaveData));
      return true;
    } catch {
      return false;
    }
  },
  exists(): boolean {
    return this.load() !== null;
  },
  clear(): void {
    try {
      storage()?.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};
