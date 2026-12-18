import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { emptyStats } from '../src/core/SaveSystem';
import type { SaveData } from '../src/core/SaveSystem';
import { PLAYERS } from '../src/data/net';
import { isPin, nameKey, weakPin } from '../src/net/names';
import { FileStore } from '../server/playerStores';
import { Players, hashPin, pinMatches } from '../server/players';
import type { PlayerFields, PlayerRow, PlayerStore } from '../server/players';

/** A store in memory that counts its writes, and can be held back to see what waits for it. */
class Memory implements PlayerStore {
  readonly label = 'memory';
  readonly rows = new Map<string, PlayerRow>();
  writes = 0;
  /** Writes of progress (not of tries, locks or devices). */
  saves = 0;
  /** Each write waits for this first. */
  slow: Promise<void> = Promise.resolve();
  async get(key: string): Promise<PlayerRow | null> {
    const r = this.rows.get(key);
    return r ? structuredClone(r) : null;
  }
  async make(row: PlayerRow): Promise<boolean> {
    if (this.rows.has(row.key)) return false;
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

const save = (cash: number): SaveData => ({ version: 1, cash, completedQuests: ['q1'], flags: {}, stats: { ...emptyStats(), n: { walk: cash } }, muted: false, garage: [], hour: 13, day: 2, savedAt: 1 });
const data = (cash: number): Omit<SaveData, 'version' | 'savedAt'> => {
  const { version: _v, savedAt: _s, ...rest } = save(cash);
  return rest;
};

describe('the players the server remembers (server/players.ts)', () => {
  it('knows a PIN by its hash only, and a name however it is written in capitals', async () => {
    const kept = await hashPin('0427');
    expect(kept).not.toContain('0427');
    expect(await pinMatches('0427', kept)).toBe(true);
    expect(await pinMatches('0428', kept)).toBe(false);
    expect(await pinMatches('0427', await hashPin('0427'))).toBe(true);
    expect(nameKey('АНА')).toBe(nameKey('ана'));
    expect(isPin('0427')).toBe(true);
    for (const bad of ['427', '04270', 'abcd', '04 7', 427, null]) expect(isPin(bad)).toBe(false);
    expect(PLAYERS.pinDigits).toBe(4);
    for (const easy of ['1234', '0000', '7777', '4321', '6789', '1212', '2580']) expect(weakPin(easy), easy).toBe(true);
    for (const fine of ['4071', '8146', '0427', '5093']) expect(weakPin(fine), fine).toBe(false);
  });

  it('never makes a new name with a PIN anyone would try first, but lets a name in with the PIN it has', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    expect(await players.open('Тео', '1234', null)).toEqual({ ok: false, reason: 'weak' });
    expect(store.rows.size).toBe(0);
    // a name made before easy PINs were refused (by hand here) still takes its own
    store.rows.set(nameKey('Тео'), { key: nameKey('Тео'), name: 'Тео', pin: await hashPin('1234'), save: null, tries: 0, locks: 0, lockedUntil: 0, made: 0, seen: 0, devices: [] });
    expect(await players.open('Тео', '1234', null)).toMatchObject({ ok: true, name: 'Тео' });
  });

  it('keeps a name shut by wrong PINs open to the devices it was let in on: nobody shuts a player out by trying', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    const made = await players.open('Лора', '4071', null);
    expect(made.ok && made.device.length).toBeGreaterThan(10);
    const mine = made.ok ? made.device : '';
    const other = await players.open('Лора', '4071', null);
    const second = other.ok ? other.device : '';
    expect(second).not.toBe(mine);
    // someone else tries PINs until the name is shut
    for (let i = 0; i < PLAYERS.tries; i++) await players.open('Лора', '0001', null);
    expect(await players.open('Лора', '4071', null)).toMatchObject({ ok: false, reason: 'locked' });
    expect(await players.open('Лора', '4071', null, 'made-up')).toMatchObject({ ok: false, reason: 'locked' });
    // her own devices get in, keeping their keys, and the lock is gone
    expect(await players.open('Лора', '4071', null, mine)).toMatchObject({ ok: true, device: mine, known: true });
    expect(await players.open('Лора', '4071', null, second)).toMatchObject({ ok: true, device: second, known: true });
    expect(store.rows.get(nameKey('Лора'))).toMatchObject({ tries: 0, locks: 0, lockedUntil: 0 });
    // a wrong PIN from her own device is wrong, but does not shut her out
    for (let i = 0; i < PLAYERS.tries; i++) await players.open('Лора', '0001', null, mine);
    expect(await players.open('Лора', '0001', null, mine)).toEqual({ ok: false, reason: 'pin', left: PLAYERS.tries - 1 });
    expect(await players.open('Лора', '4071', null, mine)).toMatchObject({ ok: true });
    // only the newest devices are kept
    for (let i = 0; i < PLAYERS.devices + 2; i++) await players.open('Лора', '4071', null);
    expect(store.rows.get(nameKey('Лора'))!.devices).toHaveLength(PLAYERS.devices);
  });

  it('lets nobody in with progress the store holds but cannot read: never an empty hero over it', async () => {
    const store = new Memory();
    const players = new Players(store, () => 0);
    await players.open('Нели', '4071', save(300));
    store.rows.get(nameKey('Нели'))!.save = { version: 2 } as never;
    await expect(players.open('Нели', '4071', null)).rejects.toThrow(/cannot be read/);
  });

  it('makes a new name with its PIN and the progress its browser brought; the right PIN brings it back anywhere', async () => {
    const store = new Memory();
    const players = new Players(store, () => 1000);
    const first = await players.open('Ана', '4071', save(500));
    expect(first).toMatchObject({ ok: true, name: 'Ана', fresh: true });
    expect(first.ok && first.save?.cash).toBe(500);
    expect(first.ok && first.save?.name).toBe('Ана');
    // another device, the name in other capitals and no save of its own
    const again = await players.open('ана', '4071', null);
    expect(again).toMatchObject({ ok: true, name: 'Ана', fresh: false });
    expect(again.ok && again.save?.cash).toBe(500);
    expect(again.ok && again.save?.stats.n.walk).toBe(500);
    // a browser's save never overwrites a name that is there
    const brought = await players.open('Ана', '4071', save(99_999));
    expect(brought.ok && brought.save?.cash).toBe(500);
  });

  it('keeps where the player was with their progress: written when they move on, brought back with the name', async () => {
    const store = new Memory();
    const players = new Players(store, () => 1000);
    await players.open('Цеци', '4071', save(10));
    players.keep('Цеци', { ...data(10), place: { x: 1200, y: -340, angle: 0.5, car: { vehicle: 'm5', color: '#223344' } } });
    await players.flush();
    players.keep('Цеци', { ...data(10), place: { x: 1500, y: -340, angle: 0.5 } });
    players.gone('Цеци');
    const r = await players.open('Цеци', '4071', null);
    expect(r.ok && r.save?.place).toEqual({ x: 1500, y: -340, angle: 0.5 });
  });

  it('counts wrong PINs and shuts the name, longer each time, even to the right PIN, until the lock passes', async () => {
    let now = 0;
    const players = new Players(new Memory(), () => now);
    await players.open('Боби', '8146', null);
    for (let i = 1; i < PLAYERS.tries; i++) expect(await players.open('Боби', '2222', null)).toEqual({ ok: false, reason: 'pin', left: PLAYERS.tries - i });
    expect(await players.open('Боби', '2222', null)).toEqual({ ok: false, reason: 'locked', wait: PLAYERS.lockMinutes[0] });
    expect(await players.open('Боби', '8146', null)).toMatchObject({ ok: false, reason: 'locked' });
    now += PLAYERS.lockMinutes[0]! * 60_000 + 1;
    // the next lock is longer
    for (let i = 1; i < PLAYERS.tries; i++) await players.open('Боби', '2222', null);
    expect(await players.open('Боби', '2222', null)).toEqual({ ok: false, reason: 'locked', wait: PLAYERS.lockMinutes[1] });
    now += PLAYERS.lockMinutes[1]! * 60_000 + 1;
    // the right one lets in and forgets the wrong ones
    expect(await players.open('Боби', '8146', null)).toMatchObject({ ok: true, name: 'Боби' });
    expect(await players.open('Боби', '2222', null)).toEqual({ ok: false, reason: 'pin', left: PLAYERS.tries - 1 });
  });

  it("writes a player's progress only when it changed, never the world's hour, and a join waits for the write of their leaving", async () => {
    const store = new Memory();
    const players = new Players(store, () => 5000);
    await players.open('Ива', '5093', save(10));
    const made = store.saves;
    // what was let in is not written again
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
    const joined = players.open('Ива', '5093', null);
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
      const first = await players.open('Рая', '4071', save(10));
      const device = first.ok ? first.device : '';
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
      const back = await players.open('Рая', '4071', null, device);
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
    await players.open('Дани', '3862', null);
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
    it('makes a row once, reads it back and changes its fields', async () => {
      const store = new FileStore(join(dir, 'players'));
      const row: PlayerRow = { key: nameKey('Мира'), name: 'Мира', pin: 'x', save: save(5), tries: 0, locks: 0, lockedUntil: 0, made: 1, seen: 1, devices: [] };
      expect(await store.get(row.key)).toBeNull();
      expect(await store.make(row)).toBe(true);
      expect(await store.make({ ...row, name: 'other' })).toBe(false);
      await store.set(row.key, { tries: 2, save: save(8) });
      const back = await store.get(row.key);
      expect(back).toMatchObject({ name: 'Мира', tries: 2 });
      expect(back?.save?.cash).toBe(8);
      // through the players, as the server does
      const players = new Players(store);
      expect(await players.open('мира', 'nope', null)).toMatchObject({ ok: false, reason: 'pin' });
    });
  });
});
