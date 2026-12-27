/**
 * The players the game server remembers: a name, the player's own password, and their
 * progress (a save: cash, missions, flags, stats, achievements, cars). A name is made by
 * НОВ ИГРАЧ with the password it brings, and with nothing else: every player starts from
 * nothing. From then on ВХОД with the right password brings the progress kept here, on any
 * device, and the server writes it while they play (`keep`). No name is ever shut: wrong
 * passwords slow down only where they come from (`server/guesses.ts`).
 *
 * A name is let in on each device with a key of that device's (`device`, kept as a hash):
 * that device comes in again with it alone, no password typed, and may take the name over
 * from a line of its that went quiet.
 *
 * A guest (ИГРАЙ КАТО ГОСТ, `PLAYERS.guest`) is a player too, with a name the server gives
 * (Гост 4821) and no password: only the device it was made on comes in under it, by its key
 * (`guest`). One that has not played for `PLAYERS.guest.days` is forgotten: let in no more,
 * and its row taken away by the store's own expiry (`expires`).
 *
 * Where the rows are kept is a `PlayerStore` (`server/playerStores.ts`: DynamoDB on the
 * machine, a folder of files elsewhere). Everything of one name is done in order, one at a
 * time (`serial`): a join waits for the write of the same player leaving a moment before. A
 * write that fails is tried again a while later, and until it is written its progress is
 * what the name is let in with.
 */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import type { SaveData } from '../src/core/SaveSystem';
import { SAVE_VERSION, parseSave } from '../src/core/SaveSystem';
import { PLAYERS } from '../src/data/net';
import { TEXT } from '../src/data/text';
import { isGuestName, isPassword, nameKey, weakPassword } from '../src/net/names';

/** One remembered player. */
export interface PlayerRow {
  /** `nameKey(name)`: how the name is looked up. */
  key: string;
  /** The name as it was first written. */
  name: string;
  /**
   * The password's hash (`hashPassword`), never the password. A row with none (one from the
   * days of PINs) is no player: its name is free, and the next to make it writes over it.
   */
  password: string;
  save: SaveData | null;
  /** When the name was made and when its progress was last written (ms since 1970). */
  made: number;
  seen: number;
  /** The devices it was last let in on (hashes of their keys), newest first, at most `PLAYERS.devices`. */
  devices: string[];
  /** A guest's (`PLAYERS.guest`): no password, in only by the device it was made on. */
  guest?: boolean;
  /** A guest's: when the store may take the row away (seconds since 1970: DynamoDB's expiry), `PLAYERS.guest.days` after it last played. */
  expires?: number;
}

export type PlayerFields = Partial<Omit<PlayerRow, 'key'>>;

export interface PlayerStore {
  /** What the store is, for the log. */
  readonly label: string;
  get(key: string): Promise<PlayerRow | null>;
  /** Makes the row unless there is a player of its key (a row with a password): false when there was. */
  make(row: PlayerRow): Promise<boolean>;
  /** Changes these fields of the row of `key`. */
  set(key: string, fields: PlayerFields): Promise<void>;
}

/**
 * What a browser asks: to make a new name (НОВ ИГРАЧ: `make`, with a password) or to come in
 * under one (ВХОД), with the password typed or the key of a device it was let in on.
 */
export interface Ask {
  make: boolean;
  /** ИГРАЙ КАТО ГОСТ: back in as the guest `name` with `device`, or else as a new guest. */
  guest?: boolean;
  /** A guest: whether a new one may be made if it is not let back in (false: the address made many a moment ago). */
  mayMake?: boolean;
  password?: string;
  device?: string;
}

/** Why a name was not let in. */
export type Shut =
  /** НОВ ИГРАЧ: the name is someone's (theirs too: they come in by ВХОД). */
  | 'taken'
  /** ВХОД: no player has the name. */
  | 'unknown'
  /** ВХОД: the password is not the name's (or is no password). */
  | 'password'
  /** НОВ ИГРАЧ: no password, or one anyone would try first. */
  | 'weak'
  /** ВХОД with no password: the name does not know this device (any more), so the password is asked. */
  | 'device'
  /** ИГРАЙ КАТО ГОСТ: not let back in, and its address may make no new guest yet (`server/newGuests.ts`). */
  | 'slow';

export type Opened =
  /** In; `device`: this device's key for the name (`known`: it brought it). */
  | { ok: true; name: string; save: SaveData | null; fresh: boolean; device: string; known: boolean; guest?: boolean }
  | { ok: false; reason: Shut };

const DAY_MS = 24 * 3600 * 1000;

/**
 * What a guest's row holds for a password: no password's hash (`passwordMatches` takes none
 * of it), and not empty, which would make the row no player's (one from the days of PINs).
 */
const GUEST = 'guest';

/** Waits before a write that failed is tried again (ms); after the last it is given up. */
const RETRY_MS = [2_000, 10_000, 60_000, 300_000, 900_000];

const SCRYPT = { N: 1 << 14, r: 8, p: 1 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((done, fail) => scrypt(password, salt, 32, SCRYPT, (err, key) => (err ? fail(err) : done(key))));
}

/** A password as it is kept: `s1$salt$hash`, its hash worked out off the world's thread. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `s1$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

export async function passwordMatches(password: string, kept: string): Promise<boolean> {
  const [kind, salt, hash] = kept.split('$');
  if (kind !== 's1' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await derive(password, Buffer.from(salt, 'base64'));
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A new device's key for a name: only its hash is kept. */
function newDevice(): string {
  return randomBytes(18).toString('base64url');
}

export function deviceHash(device: string): string {
  return createHash('sha256').update(device).digest('base64');
}

/** The key a browser brings is one the server gave a device of `row`'s player. */
export function knowsDevice(row: Pick<PlayerRow, 'devices'>, device: string): boolean {
  return !!device && row.devices.includes(deviceHash(device));
}

/** A guest's row that has not played for `PLAYERS.guest.days`: no player any more. */
export function forgottenGuest(row: Pick<PlayerRow, 'guest' | 'seen'>, now: number): boolean {
  return !!row.guest && now - row.seen > PLAYERS.guest.days * DAY_MS;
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
  /**
   * The guests let in since the server started (their keys): each write of theirs puts off
   * their row's expiry. Never let go while the server runs: a write after they left (one
   * tried again) or a line that took over from another must put it off too, and there are
   * few (`PLAYERS.guest.perAddress`).
   */
  private readonly guests = new Set<string>();
  /** Writes that failed since the server started (`/health`). */
  failed = 0;

  constructor(
    readonly store: PlayerStore,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * Makes `name` or lets it in, as `ask` says, or says why not: a name is made with no
   * progress. Throws when the store cannot be reached, or holds progress for the name that
   * cannot be read (never let in empty: the next write would put an empty hero over it).
   */
  open(name: string, ask: Ask): Promise<Opened> {
    if (ask.guest) return this.asGuest(name, ask.device ?? '', ask.mayMake !== false);
    const key = nameKey(name);
    return this.serial(key, async (): Promise<Opened> => {
      const now = this.now();
      let row = await this.store.get(key);
      if (row && (!row.password || this.forgotten(row))) row = null;
      const { password, device = '' } = ask;
      if (ask.make) {
        // a name that is there is taken, whoever asks: НОВ ИГРАЧ never checks a password against it; nor makes a guest's
        if (row || isGuestName(name)) return { ok: false, reason: 'taken' };
        if (!isPassword(password) || weakPassword(password, name)) return { ok: false, reason: 'weak' };
        const fresh = newDevice();
        const made: PlayerRow = { key, name, password: await hashPassword(password), save: null, made: now, seen: now, devices: [deviceHash(fresh)] };
        if (await this.store.make(made)) {
          // whatever a name of the same key left unwritten (one freed since) is not this player's
          this.unwritten.delete(key);
          return { ok: true, name, save: null, fresh: true, device: fresh, known: false };
        }
        // made by another server a moment ago
        return { ok: false, reason: 'taken' };
      }
      if (!row) return { ok: false, reason: 'unknown' };
      // a guest's name has no password: only its device's key lets it in
      if (row.guest && password !== undefined) return { ok: false, reason: 'password' };
      if (password === undefined) return knowsDevice(row, device) ? this.letIn(row, device) : { ok: false, reason: 'device' };
      if (!isPassword(password) || !(await passwordMatches(password, row.password))) return { ok: false, reason: 'password' };
      return this.letIn(row, device);
    });
  }

  /** `row`'s player is in, with what is kept of them; a device it did not know gets a key of its own. */
  private async letIn(row: PlayerRow, device: string): Promise<Opened> {
    const { key } = row;
    const known = knowsDevice(row, device);
    const kept = this.unwritten.get(key) ?? (row.save ? parseSave(row.save) : null);
    if (row.save && !kept) throw new Error(`the progress kept for "${key}" cannot be read`);
    const mine = known ? device : newDevice();
    if (!known) await this.store.set(key, { devices: [deviceHash(mine), ...row.devices].slice(0, PLAYERS.devices) });
    if (kept) this.kept.set(key, digest(kept));
    if (row.guest) {
      this.guests.add(key);
      // come back: forgotten only `PLAYERS.guest.days` from now, whatever they do this time
      await this.store.set(key, { seen: this.now(), expires: this.expiry() });
    }
    return { ok: true, name: row.name, save: kept, fresh: false, device: mine, known, ...(row.guest ? { guest: true } : {}) };
  }

  /**
   * ИГРАЙ КАТО ГОСТ: back in as the guest `name`, if this device made it and it is not
   * forgotten; else a new guest, with a free name of `TEXT.net.guestPrefix` and digits (more
   * of them after a few names found taken), who starts from nothing.
   */
  private async asGuest(name: string, device: string, mayMake: boolean): Promise<Opened> {
    if (name && device && isGuestName(name)) {
      const key = nameKey(name);
      const back = await this.serial(key, async () => {
        const row = await this.store.get(key);
        return row?.guest && !this.forgotten(row) && knowsDevice(row, device) ? this.letIn(row, device) : null;
      });
      if (back) return back;
    }
    if (!mayMake) return { ok: false, reason: 'slow' };
    const { digits } = PLAYERS.guest;
    for (let tried = 0; tried < 40; tried++) {
      const n = digits + Math.floor(tried / 10);
      const made = `${TEXT.net.guestPrefix} ${randomInt(10 ** (n - 1), 10 ** n)}`;
      const key = nameKey(made);
      const opened = await this.serial(key, async (): Promise<Opened | null> => {
        const now = this.now();
        const fresh = newDevice();
        const row: PlayerRow = { key, name: made, password: GUEST, save: null, made: now, seen: now, devices: [deviceHash(fresh)], guest: true, expires: this.expiry() };
        // a name of a guest forgotten but whose row is still there is passed over: there are many others
        if (!(await this.store.make(row))) return null;
        this.unwritten.delete(key);
        this.guests.add(key);
        return { ok: true, name: made, save: null, fresh: true, device: fresh, known: false, guest: true };
      });
      if (opened) return opened;
    }
    throw new Error('no free name for a guest');
  }

  private forgotten(row: PlayerRow): boolean {
    return forgottenGuest(row, this.now());
  }

  /** When a guest who plays now may be taken away by the store (seconds since 1970). */
  private expiry(): number {
    return Math.ceil((this.now() + PLAYERS.guest.days * DAY_MS) / 1000);
  }

  /**
   * Gives `name` a new password (the owner's, for a player who forgot theirs: `npm run
   * player-password`) and forgets every device it knew: only the new password lets it in.
   * False when no player has the name. Done by another process than the game server's, it
   * is not in the server's order of that name's work: best while the player is not coming in.
   */
  setPassword(name: string, password: string): Promise<boolean> {
    const key = nameKey(name);
    return this.serial(key, async () => {
      const row = await this.store.get(key);
      // a guest has no password to be given: one would lock its own device out
      if (!row?.password || row.guest) return false;
      await this.store.set(key, { password: await hashPassword(password), devices: [] });
      return true;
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
        await this.store.set(key, { save: newest, seen: this.now(), ...(this.guests.has(key) ? { expires: this.expiry() } : {}) });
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
  return parseSave({ ...own, muted: false, name, version: SAVE_VERSION, savedAt: now })!;
}

/** What a save holds, short: its time aside (it is new every time). */
function digest(save: SaveData): string {
  return createHash('sha1').update(JSON.stringify({ ...save, savedAt: 0 })).digest('base64');
}
