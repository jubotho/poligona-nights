/**
 * The players the game server remembers: a name, the player's own PIN, and their progress
 * (a save: cash, missions, flags, stats, achievements, cars). A name that comes for the
 * first time is made with the PIN it brings and the save its browser brings; from then on
 * the right PIN brings the progress kept here, on any device, and the server writes it
 * while they play (`keep`). Wrong PINs are counted and shut the name for a while
 * (`PLAYERS` in `src/data/net.ts`).
 *
 * A name is let in on each device with a key of that device's (`device`, kept as a hash):
 * a name shut by wrong PINs stays open to the devices it was last let in on, so nobody can
 * shut a player out of their own name by trying PINs.
 *
 * Where the rows are kept is a `PlayerStore` (`server/playerStores.ts`: DynamoDB on the
 * machine, a folder of files elsewhere). Everything of one name is done in order, one at a
 * time (`serial`): a join waits for the write of the same player leaving a moment before. A
 * write that fails is tried again a while later, and until it is written its progress is
 * what the name is let in with.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { SaveData } from '../src/core/SaveSystem';
import { parseSave } from '../src/core/SaveSystem';
import { PLAYERS } from '../src/data/net';
import { nameKey, weakPin } from '../src/net/names';

/** One remembered player. */
export interface PlayerRow {
  /** `nameKey(name)`: how the name is looked up. */
  key: string;
  /** The name as it was first written. */
  name: string;
  /** The PIN's hash (`hashPin`), never the PIN. */
  pin: string;
  save: SaveData | null;
  /** Wrong PINs in a row since the last lock or the last right one. */
  tries: number;
  /** Locks in a row: each is longer (`PLAYERS.lockMinutes`). */
  locks: number;
  /** Until when (ms since 1970) no PIN is taken. */
  lockedUntil: number;
  /** When the name was made and when its progress was last written (ms since 1970). */
  made: number;
  seen: number;
  /** The devices it was last let in on (hashes of their keys), newest first, at most `PLAYERS.devices`. */
  devices: string[];
}

export type PlayerFields = Partial<Omit<PlayerRow, 'key'>>;

export interface PlayerStore {
  /** What the store is, for the log. */
  readonly label: string;
  get(key: string): Promise<PlayerRow | null>;
  /** Makes the row unless there is one of its key: false when there was. */
  make(row: PlayerRow): Promise<boolean>;
  /** Changes these fields of the row of `key`. */
  set(key: string, fields: PlayerFields): Promise<void>;
}

export type Opened =
  /** In; `device`: this device's key for the name (`known`: it brought it). */
  | { ok: true; name: string; save: SaveData | null; fresh: boolean; device: string; known: boolean }
  /** `left`: wrong PINs before the name is shut to other devices (0: this device is not shut out). */
  | { ok: false; reason: 'pin'; left: number }
  | { ok: false; reason: 'weak' }
  | { ok: false; reason: 'locked'; wait: number };

/** Waits before a write that failed is tried again (ms); after the last it is given up. */
const RETRY_MS = [2_000, 10_000, 60_000, 300_000, 900_000];

const SCRYPT = { N: 1 << 14, r: 8, p: 1 };

function derive(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((done, fail) => scrypt(pin, salt, 32, SCRYPT, (err, key) => (err ? fail(err) : done(key))));
}

/** A PIN as it is kept: `s1$salt$hash`, its hash worked out off the world's thread. */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  return `s1$${salt.toString('base64')}$${(await derive(pin, salt)).toString('base64')}`;
}

export async function pinMatches(pin: string, kept: string): Promise<boolean> {
  const [kind, salt, hash] = kept.split('$');
  if (kind !== 's1' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await derive(pin, Buffer.from(salt, 'base64'));
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A new device's key for a name: only its hash is kept. */
function newDevice(): string {
  return randomBytes(18).toString('base64url');
}

function deviceHash(device: string): string {
  return createHash('sha256').update(device).digest('base64');
}

export class Players {
  /** The last of each name's work, so the next waits for it. */
  private readonly chains = new Map<string, Promise<unknown>>();
  /** A save to be written, by name: only the newest is, when its turn comes. */
  private readonly pending = new Map<string, SaveData>();
  /** The newest save of a name whose write failed, until one is written: what it is let in with meanwhile. */
  private readonly unwritten = new Map<string, SaveData>();
  /** What was last kept of each player now playing (a hash of it): the same is not written twice. */
  private readonly kept = new Map<string, string>();
  /** Writes that failed since the server started (`/health`). */
  failed = 0;

  constructor(
    readonly store: PlayerStore,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Lets `name` in with `pin` (and the key `device` brings, if any), or says why not; a name
   * never seen is made, with `brought` as its progress. Throws when the store cannot be
   * reached, or holds progress for the name that cannot be read (never let in empty: the
   * next write would put an empty hero over it).
   */
  open(name: string, pin: string, brought: SaveData | null, device = ''): Promise<Opened> {
    const key = nameKey(name);
    return this.serial(key, async (): Promise<Opened> => {
      const now = this.now();
      let row = await this.store.get(key);
      if (!row) {
        if (weakPin(pin)) return { ok: false, reason: 'weak' };
        const save = brought ? ownSave(brought, name, now) : null;
        const fresh = newDevice();
        row = { key, name, pin: await hashPin(pin), save, tries: 0, locks: 0, lockedUntil: 0, made: now, seen: now, devices: [deviceHash(fresh)] };
        // made by another server a moment ago: this one's PIN is checked against it
        if (await this.store.make(row)) {
          if (save) this.kept.set(key, digest(save));
          return { ok: true, name, save, fresh: true, device: fresh, known: false };
        }
        row = await this.store.get(key);
        if (!row) throw new Error(`the player store neither made nor has "${key}"`);
      }
      const devices = row.devices ?? [];
      const known = !!device && devices.includes(deviceHash(device));
      if (row.lockedUntil > now && !known) return { ok: false, reason: 'locked', wait: Math.ceil((row.lockedUntil - now) / 60_000) };
      if (!(await pinMatches(pin, row.pin))) {
        const tries = row.tries + 1;
        if (tries < PLAYERS.tries) {
          await this.store.set(key, { tries });
          return { ok: false, reason: 'pin', left: PLAYERS.tries - tries };
        }
        const locks = row.locks + 1;
        const minutes = PLAYERS.lockMinutes[Math.min(locks, PLAYERS.lockMinutes.length) - 1]!;
        await this.store.set(key, { tries: 0, locks, lockedUntil: now + minutes * 60_000 });
        return known ? { ok: false, reason: 'pin', left: 0 } : { ok: false, reason: 'locked', wait: minutes };
      }
      const kept = this.unwritten.get(key) ?? (row.save ? parseSave(row.save) : null);
      if (row.save && !kept) throw new Error(`the progress kept for "${key}" cannot be read`);
      const mine = known ? device : newDevice();
      const fields = known ? {} : { devices: [deviceHash(mine), ...devices].slice(0, PLAYERS.devices) };
      if (row.tries || row.locks || row.lockedUntil || !known) await this.store.set(key, { tries: 0, locks: 0, lockedUntil: 0, ...fields });
      if (kept) this.kept.set(key, digest(kept));
      return { ok: true, name: row.name, save: kept, fresh: false, device: mine, known };
    });
  }

  /** Writes what `name` has now, unless it is what was last written (in its turn, and only the newest). */
  keep(name: string, data: Omit<SaveData, 'version' | 'savedAt'>): void {
    const key = nameKey(name);
    const save = ownSave(data, name, this.now());
    const hash = digest(save);
    if (this.kept.get(key) === hash) return;
    this.kept.set(key, hash);
    const queued = this.pending.has(key);
    this.pending.set(key, save);
    if (!queued) this.write(key, name, 0);
  }

  /** The newest save of `key` to the store, in its turn; one that fails is tried again later. */
  private write(key: string, name: string, attempt: number): void {
    void this.serial(key, async () => {
      const newest = this.pending.get(key);
      this.pending.delete(key);
      if (!newest) return;
      try {
        await this.store.set(key, { save: newest, seen: this.now() });
        // whatever failed before is older than this
        this.unwritten.delete(key);
      } catch (err) {
        this.failed++;
        // written again with the next keep, whatever it holds then; and on its own a while later
        this.kept.delete(key);
        this.unwritten.set(key, newest);
        console.error(`players: could not keep the progress of "${name}" (try ${attempt + 1}):`, err);
        const wait = RETRY_MS[attempt];
        if (wait === undefined) return;
        const again = setTimeout(() => {
          const lost = this.unwritten.get(key);
          if (!lost || this.pending.has(key)) return;
          this.pending.set(key, lost);
          this.write(key, name, attempt + 1);
        }, wait);
        again.unref?.();
      }
    });
  }

  /** `name` has gone (after `keep`): nothing of theirs is held but the write under way. */
  gone(name: string): void {
    this.kept.delete(nameKey(name));
  }

  /** Done when everything asked of the store so far is done (the server stopping). */
  async flush(): Promise<void> {
    while (this.chains.size) await Promise.allSettled([...this.chains.values()]);
  }

  private serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const before = this.chains.get(key) ?? Promise.resolve();
    const run = before.then(work, work);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.chains.set(key, tail);
    void tail.then(() => {
      if (this.chains.get(key) === tail) this.chains.delete(key);
    });
    return run;
  }
}

/**
 * A save as the server keeps it: whose it is, and without the hour and the sound, which are
 * the world's and the browser's; in the shape and order `parseSave` gives (so the same
 * progress is the same `digest`, read back or made anew).
 */
function ownSave(data: Omit<SaveData, 'version' | 'savedAt'>, name: string, now: number): SaveData {
  const { hour: _hour, day: _day, ...own } = data;
  return parseSave({ ...own, muted: false, name, version: 1, savedAt: now })!;
}

/** What a save holds, short: its time aside (it is new every time). */
function digest(save: SaveData): string {
  return createHash('sha1').update(JSON.stringify({ ...save, savedAt: 0 })).digest('base64');
}
