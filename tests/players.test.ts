import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { emptyStats } from '../src/core/SaveSystem';
import type { SaveData } from '../src/core/SaveSystem';
import { PLAYERS } from '../src/data/net';
import { isGuestName, isPassword, nameKey, onlyDigits, typedPassword, weakPassword } from '../src/net/names';
import { Guesses, guessKey } from '../server/guesses';
import { NewGuests } from '../server/newGuests';
import { FileStore } from '../server/playerStores';
import { Players, hashPassword, passwordMatches } from '../server/players';
import type { PlayerFields, PlayerRow, PlayerStore } from '../server/players';

/** A store in memory that counts its writes, and can be held back to see what waits for it. */
class Memory implements PlayerStore {
  readonly label = 'memory';
  readonly rows = new Map<string, PlayerRow>();
  writes = 0;
  /** Writes of progress (not of devices or passwords). */
  saves = 0;
  /** Each write waits for this first. */
  slow: Promise<void> = Promise.resolve();
  async get(key: string): Promise<PlayerRow | null> {
    const r = this.rows.get(key);
    return r ? structuredClone(r) : null;
  }
  async make(row: PlayerRow): Promise<boolean> {
    // a row with no password (from the days of PINs) is no player: written over, as the real stores do
    if (this.rows.get(row.key)?.password) return false;
    this.rows.set(row.key, structuredClone(row));
    this.writes++;
    if (row.save) this.saves++;
    return true;
  }
  async set(key: string, fields: PlayerFields): Promise<void> {
    await this.slow;
    this.rows.set(key, { ...this.rows.get(key)!, ...structuredClone(fields) });
    this.writes++;
    if (fields.save) this.saves++;
  }
}

const save = (cash: number): SaveData => ({ version: 1, cash, completedQuests: ['q1'], flags: {}, stats: { ...emptyStats(), n: { walk: cash }, seen: { achievement: ['first-steps'] } }, muted: false, garage: [], hour: 13, day: 2, savedAt: 1 });
const data = (cash: number): Omit<SaveData, 'version' | 'savedAt'> => {
  const { version: _v, savedAt: _s, ...rest } = save(cash);
  return rest;
};
const MAKE = (password: string, device?: string) => ({ make: true, password, ...(device ? { device } : {}) });
const IN = (password: string, device?: string) => ({ make: false, password, ...(device ? { device } : {}) });
const DEVICE = (device: string) => ({ make: false, device });

/** A player made and given some progress, as if they had played. */
async function played(players: Players, name: string, password: string, cash: number): Promise<string> {
  const r = await players.open(name, MAKE(password));
  if (!r.ok) throw new Error(`could not make ${name}: ${r.reason}`);
  players.keep(name, data(cash));
  players.gone(name);
  await players.flush();
  return r.device;
}

describe('passwords (src/net/names.ts)', () => {
  it('are 6 to 12 small Latin letters and digits; what is typed is made so, and the player told what was left out', () => {
    expect(PLAYERS.password).toEqual({ min: 6, max: 12 });
    for (const fine of ['kotkata', 'zxyqwvbn', 'abcxyzabcxyz', 'kotka1', 'k0tk4t4', '2010kotka', '123456']) expect(isPassword(fine), fine).toBe(true);
    for (const bad of ['kotka', 'kotk1', 'abcxyzabcxy12', 'Kotkata', 'котката', 'kot kata', 'kotka-1', '', 42, null, undefined]) expect(isPassword(bad), String(bad)).toBe(false);
    expect(typedPassword('KotKaTa')).toEqual({ password: 'kotkata', dropped: false });
    expect(typedPassword('Kot1Ka')).toEqual({ password: 'kot1ka', dropped: false });
    expect(typedPassword('котка')).toEqual({ password: '', dropped: true });
    expect(typedPassword('kot ka-1')).toEqual({ password: 'kotka1', dropped: true });
    expect(typedPassword('a'.repeat(20)).password).toHaveLength(PLAYERS.password.max);
    expect(typedPassword('a'.repeat(20)).dropped).toBe(false);
  });

  it('that anyone would try first are never given to a new name', () => {
    for (const easy of ['aaaaaa', 'ababab', 'abcabcabc', 'abcdef', 'fedcba', 'qwerty', 'qwertyuiop', 'asdfgh', 'lkjhgf', 'zxcvbn', 'password', 'parola', 'iloveyou', 'minecraft', 'passwordab', 'passwo'])
      expect(weakPassword(easy), easy).toBe(true);
    expect(weakPassword('svetoslav', 'Svetoslav')).toBe(true);
    expect(weakPassword('ivoivoxx', 'Ivo')).toBe(false);
    expect(weakPassword('mimimariya', 'Mariya')).toBe(true);
    for (const fine of ['kotkata', 'zelenkon', 'plovdivski', 'trimeceta', 'nightsky'.replace('nights', 'bright')]) expect(weakPassword(fine, 'Ана'), fine).toBe(false);
  });

  it('with digits: never digits alone, nor easy letters with digits before or after them', () => {
    // digits alone are a date, a phone or a PIN
    for (const digits of ['123456', '20112012', '0888123456', '583920']) {
      expect(onlyDigits(digits), digits).toBe(true);
      expect(weakPassword(digits), digits).toBe(true);
    }
    // easy as a whole, or easy letters and digits
    for (const easy of ['121212', '654321', 'abc123', 'qwerty123', 'qwerty2010', '2010qwerty', 'password1', 'parola2012', 'a12345', 'zz1111', 'abcdef12'])
      expect(weakPassword(easy), easy).toBe(true);
    expect(weakPassword('sveto2012', 'Свето')).toBe(true);
    expect(weakPassword('ivo123', 'Иво')).toBe(true);
    expect(weakPassword('2013teodora', 'Теодора')).toBe(true);
    // letters of one's own with digits are fine, and a few letters are no common word
    for (const fine of ['kotka7', 'k0tk4t4', 'zelen42', 'pol8273', 'sun2010', 'x93847', 'mi6ka3', '7dzhudzhe']) expect(weakPassword(fine, 'Ана'), fine).toBe(false);
    expect(onlyDigits('kotka7')).toBe(false);
    expect(nameKey('АНА')).toBe(nameKey('ана'));
  });
});

describe('the players the server remembers (server/players.ts)', () => {
  it('knows a password by its hash only', async () => {
    const kept = await hashPassword('kotkata');
    expect(kept).not.toContain('kotkata');
    expect(await passwordMatches('kotkata', kept)).toBe(true);
    expect(await passwordMatches('kotkatb', kept)).toBe(false);
    expect(await passwordMatches('kotkata', await hashPassword('kotkata'))).toBe(true);
  });

  it('НОВ ИГРАЧ makes a name with no progress at all, and says a name that is there is taken, checking no password', async () => {
    const store = new Memory();
    const players = new Players(store, () => 1000);
    const made = await players.open('Ана', MAKE('kotkata'));
    expect(made).toMatchObject({ ok: true, name: 'Ана', fresh: true, save: null, known: false });
    expect(store.rows.get(nameKey('Ана'))).toMatchObject({ name: 'Ана', save: null, made: 1000 });
    expect(Object.keys(store.rows.get(nameKey('Ана'))!).sort()).toEqual(['devices', 'key', 'made', 'name', 'password', 'save', 'seen']);
    // someone else wants the name, in other capitals
    expect(await players.open('АНА', MAKE('zelenkon'))).toEqual({ ok: false, reason: 'taken' });
    expect(await players.open('ана', MAKE('kotkatb'))).toEqual({ ok: false, reason: 'taken' });
    // her own password too: НОВ ИГРАЧ is no way to guess one; she comes in by ВХОД
    expect(await players.open('ана', MAKE('kotkata'))).toEqual({ ok: false, reason: 'taken' });
    expect(await players.open('ана', IN('kotkata'))).toMatchObject({ ok: true, name: 'Ана', fresh: false });
  });

  it('never makes a new name with a password anyone would try first, or with none', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    for (const easy of ['qwerty', 'aaaaaa', 'parola', 'teodora', '20112012', 'teodora2013', 'qwerty123']) expect(await players.open('Теодора', MAKE(easy))).toEqual({ ok: false, reason: 'weak' });
    for (const bad of ['kotka', 'КОТКАТА', 'kotka-1', '']) expect(await players.open('Теодора', MAKE(bad))).toEqual({ ok: false, reason: 'weak' });
    expect(await players.open('Теодора', { make: true })).toEqual({ ok: false, reason: 'weak' });
    expect(store.rows.size).toBe(0);
  });

  it('makes and lets in a name whose password has digits', async () => {
    const players = new Players(new Memory(), () => 0);
    expect(await players.open('Теодора', MAKE('k0tk4t4'))).toMatchObject({ ok: true, fresh: true });
    players.gone('Теодора');
    await players.flush();
    expect(await players.open('Теодора', { make: false, password: 'k0tk4t4' })).toMatchObject({ ok: true, fresh: false });
    players.gone('Теодора');
    expect(await players.open('Теодора', { make: false, password: 'kotkata' })).toEqual({ ok: false, reason: 'password' });
  });

  it('ВХОД says when no player has the name and when the password is wrong; the right one brings the progress anywhere', async () => {
    const store = new Memory();
    const players = new Players(store, () => 1000);
    expect(await players.open('Боби', IN('kotkata'))).toEqual({ ok: false, reason: 'unknown' });
    await played(players, 'Боби', 'zelenkon', 500);
    expect(await players.open('Боби', IN('zelenkoo'))).toEqual({ ok: false, reason: 'password' });
    expect(await players.open('Боби', IN('ZELENKON'))).toEqual({ ok: false, reason: 'password' });
    const back = await players.open('боби', IN('zelenkon'));
    expect(back).toMatchObject({ ok: true, name: 'Боби', fresh: false, known: false });
    expect(back.ok && back.save?.cash).toBe(500);
    expect(back.ok && back.save?.stats.seen.achievement).toEqual(['first-steps']);
  });

  it('shuts no name, however many wrong passwords: the right one is in at once', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    await played(players, 'Све', 'trimeceta', 70);
    for (let i = 0; i < 50; i++) expect(await players.open('Све', IN(`wrongpass${String.fromCharCode(97 + (i % 26))}`))).toEqual({ ok: false, reason: 'password' });
    const r = await players.open('Све', IN('trimeceta'));
    expect(r.ok && r.save?.cash).toBe(70);
    expect(store.rows.get(nameKey('Све'))).not.toHaveProperty('tries');
  });

  it('a new name starts from nothing even on a device another player played on', async () => {
    const players = new Players(new Memory(), () => 0);
    const device = await played(players, 'Ана', 'kotkata', 900);
    const other = await players.open('Вики', MAKE('plovdivski', device));
    expect(other).toMatchObject({ ok: true, name: 'Вики', fresh: true, save: null });
    expect(other.ok && other.device).not.toBe(device);
  });

  it('lets a device the name knows in with its key alone; one it does not know is asked for the password', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    const mine = await played(players, 'Лора', 'kotkata', 40);
    expect(await players.open('Лора', DEVICE(mine))).toMatchObject({ ok: true, device: mine, known: true });
    expect(await players.open('Лора', DEVICE('made-up'))).toEqual({ ok: false, reason: 'device' });
    expect(await players.open('Лора', { make: false })).toEqual({ ok: false, reason: 'device' });
    expect(await players.open('Нели', DEVICE(mine))).toEqual({ ok: false, reason: 'unknown' });
    // a password typed on a known device is still checked
    expect(await players.open('Лора', IN('kotkatb', mine))).toEqual({ ok: false, reason: 'password' });
    // another device gets a key of its own; only the newest are kept
    const second = await players.open('Лора', IN('kotkata'));
    expect(second.ok && second.device).not.toBe(mine);
    for (let i = 0; i < PLAYERS.devices + 2; i++) await players.open('Лора', IN('kotkata'));
    expect(store.rows.get(nameKey('Лора'))!.devices).toHaveLength(PLAYERS.devices);
    expect(await players.open('Лора', DEVICE(mine))).toEqual({ ok: false, reason: 'device' });
  });

  it('a new password from the owner lets in only with it: the old one and every device known are forgotten', async () => {
    const players = new Players(new Memory(), () => 0);
    const mine = await played(players, 'Дани', 'kotkata', 33);
    expect(await players.setPassword('Нико', 'plovdivski')).toBe(false);
    expect(await players.setPassword('дани', 'plovdivski')).toBe(true);
    expect(await players.open('Дани', DEVICE(mine))).toEqual({ ok: false, reason: 'device' });
    expect(await players.open('Дани', IN('kotkata'))).toEqual({ ok: false, reason: 'password' });
    const r = await players.open('Дани', IN('plovdivski'));
    expect(r.ok && r.save?.cash).toBe(33);
  });

  it('takes a row from the days of PINs for no player: the name is free, and made from nothing', async () => {
    const store = new Memory();
    const players = new Players(store, () => 7);
    store.rows.set(nameKey('Тео'), { key: nameKey('Тео'), name: 'Тео', save: save(99_999), pin: 's1$a$b', tries: 0, devices: ['x'] } as unknown as PlayerRow);
    expect(await players.open('Тео', IN('kotkata'))).toEqual({ ok: false, reason: 'unknown' });
    expect(await players.open('Тео', MAKE('kotkata'))).toMatchObject({ ok: true, fresh: true, save: null });
    expect(store.rows.get(nameKey('Тео'))).not.toHaveProperty('pin');
    expect(store.rows.get(nameKey('Тео'))!.save).toBeNull();
  });

  it('lets nobody in with progress the store holds but cannot read: never an empty hero over it', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    await played(players, 'Нели', 'kotkata', 300);
    store.rows.get(nameKey('Нели'))!.save = { version: 2 } as never;
    await expect(players.open('Нели', IN('kotkata'))).rejects.toThrow(/cannot be read/);
  });

  it('keeps where the player was with their progress: written when they move on, brought back with the name', async () => {
    const store = new Memory();
    const players = new Players(store, () => 1000);
    await players.open('Цеци', MAKE('kotkata'));
    players.keep('Цеци', { ...data(10), place: { x: 1200, y: -340, angle: 0.5, car: { vehicle: 'm5', color: '#223344' } } });
    await players.flush();
    players.keep('Цеци', { ...data(10), place: { x: 1500, y: -340, angle: 0.5 } });
    players.gone('Цеци');
    const r = await players.open('Цеци', IN('kotkata'));
    expect(r.ok && r.save?.place).toEqual({ x: 1500, y: -340, angle: 0.5 });
  });

  it("writes a player's progress only when it changed, never the world's hour, and a join waits for the write of their leaving", async () => {
    const store = new Memory();
    const players = new Players(store, () => 5000);
    await played(players, 'Ива', 'kotkata', 10);
    const made = store.saves;
    // what was let in is not written again
    await players.open('Ива', IN('kotkata'));
    players.keep('Ива', data(10));
    await players.flush();
    expect(store.saves).toBe(made);
    players.keep('Ива', data(20));
    players.keep('Ива', data(20));
    await players.flush();
    expect(store.saves).toBe(made + 1);
    const row = store.rows.get(nameKey('Ива'))!;
    expect(row.save?.cash).toBe(20);
    expect(row.save?.hour).toBeUndefined();
    expect(row.save?.day).toBeUndefined();
    // leaving with more, the store slow: on another device a moment later, the join waits and brings it
    let go!: () => void;
    store.slow = new Promise((done) => (go = done));
    players.keep('Ива', data(30));
    players.keep('Ива', data(40));
    players.gone('Ива');
    const joined = players.open('Ива', IN('kotkata'));
    go();
    const r = await joined;
    expect(r.ok && r.save?.cash).toBe(40);
    // only the newest of the two went to the store
    expect(store.saves).toBe(made + 2);
  });

  it('tries a write that failed again on its own, and lets the player in with it meanwhile', async () => {
    vi.useFakeTimers();
    try {
      const store = new Memory();
      const players = new Players(store, () => 0);
      const device = await played(players, 'Рая', 'kotkata', 10);
      store.slow = Promise.reject(new Error('the store is away'));
      store.slow.catch(() => {});
      const errors = console.error;
      console.error = () => {};
      // she leaves with more; the write fails
      players.keep('Рая', data(90));
      players.gone('Рая');
      await players.flush();
      console.error = errors;
      expect(store.rows.get(nameKey('Рая'))!.save?.cash).toBe(10);
      // back before it is written: in with what she left with
      const back = await players.open('Рая', DEVICE(device));
      expect(back.ok && back.save?.cash).toBe(90);
      // the store is back: the write goes on its own
      store.slow = Promise.resolve();
      await vi.advanceTimersByTimeAsync(3000);
      await players.flush();
      expect(store.rows.get(nameKey('Рая'))!.save?.cash).toBe(90);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells a write that failed, and writes the progress again the next time', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    await players.open('Дани', MAKE('kotkata'));
    store.slow = Promise.reject(new Error('the store is away'));
    store.slow.catch(() => {});
    const errors = console.error;
    console.error = () => {};
    players.keep('Дани', data(70));
    await players.flush();
    console.error = errors;
    expect(players.failed).toBe(1);
    store.slow = Promise.resolve();
    players.keep('Дани', data(70));
    await players.flush();
    expect(store.rows.get(nameKey('Дани'))!.save?.cash).toBe(70);
  });

  describe('a folder of files (development, smoke)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'players-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    it('makes a row once, reads it back and changes its fields; writes over one from the days of PINs', async () => {
      const store = new FileStore(join(dir, 'players'));
      const row: PlayerRow = { key: nameKey('Мира'), name: 'Мира', password: await hashPassword('kotkata'), save: save(5), made: 1, seen: 1, devices: [] };
      expect(await store.get(row.key)).toBeNull();
      expect(await store.make(row)).toBe(true);
      expect(await store.make({ ...row, name: 'other' })).toBe(false);
      await store.set(row.key, { seen: 2, save: save(8) });
      const back = await store.get(row.key);
      expect(back).toMatchObject({ name: 'Мира', seen: 2 });
      expect(back?.save?.cash).toBe(8);
      // through the players, as the server does
      const players = new Players(store);
      expect(await players.open('мира', IN('kotkatb'))).toEqual({ ok: false, reason: 'password' });
      expect(await players.open('мира', IN('kotkata'))).toMatchObject({ ok: true, name: 'Мира' });
      // a row of before, with a PIN and no password, is written over
      const old = { ...row, key: nameKey('Тео'), name: 'Тео', password: undefined, pin: 'x' } as unknown as PlayerRow;
      expect(await store.make(old)).toBe(true);
      expect(await store.make({ ...row, key: old.key, name: 'Тео' })).toBe(true);
      expect(await store.get(old.key)).not.toHaveProperty('pin');
    });
  });
});

describe('wrong passwords slow down where they come from, never a name (server/guesses.ts)', () => {
  it('counts an IPv4 address as it is, an IPv6 one by its network (/64)', () => {
    expect(guessKey('85.130.12.7')).toBe('85.130.12.7');
    expect(guessKey('::ffff:85.130.12.7')).toBe('85.130.12.7');
    expect(guessKey('2a01:5a8:304:9b2c:1111:2222:3333:4444')).toBe('2a01:5a8:304:9b2c::/64');
    expect(guessKey('2a01:05a8:0304:9b2c:ffff::1')).toBe('2a01:5a8:304:9b2c::/64');
    expect(guessKey('2a01:5a8::1')).toBe('2a01:5a8:0:0::/64');
    expect(guessKey('::1')).toBe('0:0:0:0::/64');
    expect(guessKey('fe80::1%en0')).toBe('fe80:0:0:0::/64');
    expect(guessKey('')).toBe('');
  });

  it('waits longer after each wrong one from an address, and forgets it after a while', () => {
    let now = 0;
    const g = new Guesses(() => now);
    expect(g.wait('a')).toBe(0);
    const wrong = (at: string): void => {
      g.begin(at);
      g.tried(at, true);
    };
    wrong('a');
    expect(g.wait('a')).toBe(PLAYERS.slow[1]);
    // another address is not slowed
    expect(g.wait('b')).toBe(0);
    now += PLAYERS.slow[1]! * 1000;
    expect(g.wait('a')).toBe(0);
    wrong('a');
    expect(g.wait('a')).toBe(PLAYERS.slow[2]);
    for (let i = 0; i < 20; i++) wrong('a');
    expect(g.wait('a')).toBe(PLAYERS.slow.at(-1));
    // a right one does not take the wait away
    now += 1000;
    g.begin('a');
    g.tried('a', false);
    expect(g.wait('a')).toBe(PLAYERS.slow.at(-1)! - 1);
    now += PLAYERS.forgetMinutes * 60_000;
    expect(g.wait('a')).toBe(0);
    expect(g.size).toBe(0);
  });

  it('lets an address that tried a wrong one check one password at a time; a family coming in together never waits', () => {
    let now = 0;
    const g = new Guesses(() => now);
    g.begin('home');
    expect(g.wait('home')).toBe(0);
    g.begin('home');
    g.tried('home', false);
    g.tried('home', false);
    g.begin('x');
    g.tried('x', true);
    now += 60_000;
    expect(g.wait('x')).toBe(0);
    g.begin('x');
    expect(g.wait('x')).toBe(1);
    g.tried('x', false);
    expect(g.wait('x')).toBe(0);
  });
});

describe('guests: ИГРАЙ КАТО ГОСТ (server/players.ts, PLAYERS.guest)', () => {
  const GUEST = (device?: string) => ({ make: false, guest: true, ...(device ? { device } : {}) });
  const DAY = 24 * 3600 * 1000;

  it('knows a guest by its name alone: the prefix and digits, however written', () => {
    expect(isGuestName('Гост 4821')).toBe(true);
    expect(isGuestName('гост4821')).toBe(true);
    expect(isGuestName('  ГОСТ   12 ')).toBe(true);
    expect(isGuestName('Гост')).toBe(false);
    expect(isGuestName('Гостенин 12')).toBe(false);
    expect(isGuestName('Гост 12 б')).toBe(false);
  });

  it('makes a guest with a name of its own and no password, from nothing, and lets the same device back in with its progress', async () => {
    const store = new Memory();
    let now = 1000;
    const players = new Players(store, () => now);
    const first = await players.open('', GUEST());
    expect(first.ok && first.guest && first.fresh && first.save === null).toBe(true);
    if (!first.ok) return;
    expect(isGuestName(first.name)).toBe(true);
    expect(first.name).toMatch(/^Гост \d{4}$/);
    players.keep(first.name, data(250));
    players.gone(first.name);
    await players.flush();
    now += 5 * DAY;
    const back = await players.open(first.name, GUEST(first.device));
    expect(back.ok && back.guest && !back.fresh && back.name === first.name && back.save?.cash === 250).toBe(true);
    // played again: forgotten only `days` from now
    const row = store.rows.get(nameKey(first.name))!;
    expect(row.guest).toBe(true);
    expect(row.expires).toBe(Math.ceil((now + PLAYERS.guest.days * DAY) / 1000));
  });

  it("puts off a guest's expiry with every write of its progress", async () => {
    const store = new Memory();
    let now = 0;
    const players = new Players(store, () => now);
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    now = 3 * DAY;
    players.keep(g.name, data(10));
    await players.flush();
    expect(store.rows.get(nameKey(g.name))!.expires).toBe(Math.ceil((now + PLAYERS.guest.days * DAY) / 1000));
  });

  it('lets only the device it was made on in: another device, or one with no key, is a new guest', async () => {
    const players = new Players(new Memory(), () => 0);
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    const other = await players.open(g.name, GUEST('someone-elses-key'));
    expect(other.ok && other.fresh && other.name !== g.name).toBe(true);
    const none = await players.open(g.name, GUEST());
    expect(none.ok && none.fresh && none.name !== g.name).toBe(true);
  });

  it('forgets a guest that has not played for `days`: the device gets a new guest, from nothing', async () => {
    const store = new Memory();
    let now = 0;
    const players = new Players(store, () => now);
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    players.keep(g.name, data(900));
    players.gone(g.name);
    await players.flush();
    now += (PLAYERS.guest.days + 1) * DAY;
    const later = await players.open(g.name, GUEST(g.device));
    expect(later.ok && later.fresh && later.name !== g.name && later.save === null).toBe(true);
    // nor by ВХОД with the old key
    expect(await players.open(g.name, DEVICE(g.device))).toEqual({ ok: false, reason: 'unknown' });
  });

  it('never lets НОВ ИГРАЧ make a guest\'s name, nor anyone in under one with a password', async () => {
    const players = new Players(new Memory(), () => 0);
    expect(await players.open('Гост 1234', MAKE('kotkata7'))).toEqual({ ok: false, reason: 'taken' });
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    expect(await players.open(g.name, IN('guest00'))).toEqual({ ok: false, reason: 'password' });
    expect(await players.open(g.name, IN('kotkata7'))).toEqual({ ok: false, reason: 'password' });
    // its own device by ВХОД (a page coming back after its line was lost) is let in
    const again = await players.open(g.name, DEVICE(g.device));
    expect(again.ok && again.guest).toBe(true);
  });

  it('passes over a name a guest has: a new guest never gets it', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    const names = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const g = await players.open('', GUEST());
      if (!g.ok) throw new Error('no guest');
      names.add(g.name);
    }
    expect(names.size).toBe(30);
    expect(store.rows.size).toBe(30);
  });

  it('makes no new guest when its address may not (mayMake): only one coming back by its key is let in', async () => {
    const players = new Players(new Memory(), () => 0);
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    expect(await players.open('', { ...GUEST(), mayMake: false })).toEqual({ ok: false, reason: 'slow' });
    // a made-up name and key is no way round it
    expect(await players.open('Гост 1', { ...GUEST('made-up'), mayMake: false })).toEqual({ ok: false, reason: 'slow' });
    const back = await players.open(g.name, { ...GUEST(g.device), mayMake: false });
    expect(back.ok && back.name === g.name).toBe(true);
  });

  it('never gives a guest a password: the owner\'s new one would lock its device out', async () => {
    const players = new Players(new Memory(), () => 0);
    const g = await players.open('', GUEST());
    if (!g.ok) throw new Error('no guest');
    expect(await players.setPassword(g.name, 'kotkata7')).toBe(false);
    const back = await players.open(g.name, GUEST(g.device));
    expect(back.ok && back.name === g.name).toBe(true);
  });

  it('knows a guest\'s name under Latin letters that look Cyrillic', () => {
    expect(isGuestName('Гoст 4821')).toBe(true);
    expect(isGuestName('ГOCT 4821')).toBe(true);
  });

  it('lets one address make only so many new guests a while', () => {
    let now = 0;
    const guests = new NewGuests(() => now);
    const { count, minutes } = PLAYERS.guest.perAddress;
    for (let i = 0; i < count; i++) {
      expect(guests.wait('203.0.113.9')).toBe(0);
      guests.add('203.0.113.9');
    }
    expect(guests.wait('203.0.113.9')).toBeGreaterThan(0);
    expect(guests.wait('198.51.100.1')).toBe(0);
    now += minutes * 60_000 + 1;
    expect(guests.wait('203.0.113.9')).toBe(0);    // one held and given back (it came back as a guest it had) is not counted
    guests.add('198.51.100.1');
    guests.release('198.51.100.1');
    for (let i = 0; i < count - 1; i++) guests.add('198.51.100.1');
    expect(guests.wait('198.51.100.1')).toBe(0);
  });
});
