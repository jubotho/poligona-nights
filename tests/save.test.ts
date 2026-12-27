import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, parseSave } from '../src/core/SaveSystem';

/** Saves as they were kept, word for word, and what reading each gives, to the order of its keys. */
const CURRENT = {
  kept:
    '{"savedAt":1700000000000,"place":{"angle":1.5,"y":20,"x":10,"speed":3,"car":{"color":"#fff","vehicle":"golf","health":5}},' +
    '"title":"first-steps","name":"Ана","garage":[{"vehicle":"golf","color":"#fff","x":1,"y":2,"angle":0}],"muted":true,"day":2,"hour":13.5,' +
    '"stats":{"seen":{"street":["ул. Х"],"achievement":["first-steps"]},"best":{"speed":120},"n":{"walk":10.5,"drive":20}},' +
    '"flags":{"b":true,"a":1,"c":"x"},"completedQuests":["q2","q1"],"cash":1234,"version":1,"extra":"gone"}',
  read:
    '{"version":1,"cash":1234,"completedQuests":["q2","q1"],"flags":{"b":true,"a":1,"c":"x"},' +
    '"stats":{"n":{"walk":10.5,"drive":20},"best":{"speed":120},"seen":{"achievement":["first-steps"],"street":["ул. Х"]}},' +
    '"hour":13.5,"day":2,"muted":true,"garage":[{"vehicle":"golf","color":"#fff","x":1,"y":2,"angle":0}],"name":"Ана","title":"first-steps",' +
    '"place":{"x":10,"y":20,"angle":1.5,"car":{"vehicle":"golf","color":"#fff"}},"savedAt":1700000000000}',
};

/** From before the generic counters: no hour, no garage, the old fields in `stats`. */
const OLD = {
  kept:
    '{"version":1,"cash":120,"completedQuests":["q1"],"flags":{},"stats":{"distanceDriven":1234.5,"vehiclesStolen":3,' +
    '"timesArrested":0,"playTime":"600","cashEarned":-5},"muted":false,"savedAt":5}',
  read:
    '{"version":1,"cash":120,"completedQuests":["q1"],"flags":{},"stats":{"n":{"taken":3,"drive":1234.5},"best":{},"seen":{}},' +
    '"muted":false,"garage":[],"savedAt":5}',
};

const DAMAGED = {
  kept:
    `{"version":1,"cash":-5,"completedQuests":"q1","flags":[1],"stats":null,"hour":"12","day":null,"muted":1,"garage":{},"name":"","title":"${'x'.repeat(61)}",` +
    '"place":{"x":1,"y":2},"savedAt":"now"}',
  read: '{"version":1,"cash":-5,"completedQuests":[],"flags":{},"stats":{"n":{},"best":{},"seen":{}},"muted":true,"garage":[],"savedAt":0}',
};

const BARE = {
  kept: '{"version":1,"cash":0}',
  read: '{"version":1,"cash":0,"completedQuests":[],"flags":{},"stats":{"n":{},"best":{},"seen":{}},"muted":false,"garage":[],"savedAt":0}',
};

const read = (kept: string): string => JSON.stringify(parseSave(JSON.parse(kept)));
const stats = (raw: unknown) => parseSave({ version: 1, cash: 0, stats: raw })!.stats;
/** `count` entries, `k0`, `k1`… */
const many = <T>(count: number, value: T): Record<string, T> => Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, value]));

describe('reading a save', () => {
  it.each([['current', CURRENT], ['old', OLD], ['damaged', DAMAGED], ['bare', BARE]])('%s: the exact JSON, and the same when read again', (_, save) => {
    expect(read(save.kept)).toBe(save.read);
    expect(read(save.read)).toBe(save.read);
  });

  it('leaves what it was given as it was', () => {
    const raw: unknown = JSON.parse(OLD.kept);
    parseSave(raw);
    expect(JSON.stringify(raw)).toBe(OLD.kept);
  });

  it('refuses what is no save, and one with no cash', () => {
    for (const raw of [null, undefined, 'x', 7, true, [], {}]) expect(parseSave(raw)).toBeNull();
    for (const cash of [undefined, null, '10', NaN, Infinity]) expect(parseSave({ version: 1, cash })).toBeNull();
  });

  it('refuses a version it does not know', () => {
    for (const version of [undefined, null, 0, -1, 1.5, SAVE_VERSION + 1, NaN, '1', 'toString', true]) {
      expect(parseSave({ ...JSON.parse(CURRENT.kept), version }), String(version)).toBeNull();
    }
  });
});

describe('the counters from before the generic ones', () => {
  it('are added to the counts already there, which keep their order', () => {
    expect(JSON.stringify(stats({ vehiclesStolen: 3, jobsCompleted: 1, n: { walk: 1, taken: 2 } }).n)).toBe('{"walk":1,"taken":5,"jobs":1}');
  });

  it('are added after the cleaning: not to a bad count, and past the most keys', () => {
    expect(stats({ vehiclesStolen: 3, n: { taken: 'x' } }).n).toEqual({ taken: 3 });
    const { n } = stats({ vehiclesStolen: 3, n: many(800, 1) });
    expect(Object.keys(n)).toHaveLength(801);
    expect(n.taken).toBe(3);
  });
});

describe('a save too large', () => {
  it('keeps the first flags, counts, bests and kinds', () => {
    const save = parseSave({ version: 1, cash: 0, flags: many(600, true), stats: { n: many(900, 1), best: many(60, 1), seen: many(25, ['a']) } })!;
    expect(Object.keys(save.flags)).toEqual(Object.keys(many(500, true)));
    expect(Object.keys(save.stats.n)).toEqual(Object.keys(many(800, 1)));
    expect(Object.keys(save.stats.best)).toEqual(Object.keys(many(50, 1)));
    expect(Object.keys(save.stats.seen)).toEqual(Object.keys(many(20, 1)));
  });

  it('drops a key, a name and a word that are too long', () => {
    const save = parseSave({
      version: 1, cash: 0,
      flags: { ok: 'x'.repeat(200), long: 'x'.repeat(201) },
      stats: { n: { ['a'.repeat(60)]: 1, ['b'.repeat(61)]: 1 }, seen: { street: ['c'.repeat(40), 'd'.repeat(41)] } },
    })!;
    expect(save.flags).toEqual({ ok: 'x'.repeat(200) });
    expect(save.stats.n).toEqual({ ['a'.repeat(60)]: 1 });
    expect(save.stats.seen).toEqual({ street: ['c'.repeat(40)] });
  });

  it('cuts the streets, never the achievements', () => {
    // 79 bytes each: 4 digits, 36 letters of two bytes, the quotes and the comma
    const street = Array.from({ length: 2000 }, (_, i) => `${1000 + i}${'ж'.repeat(36)}`);
    const { seen } = stats({ seen: { street, achievement: ['first-steps'] } });
    expect(Object.keys(seen)).toEqual(['achievement', 'street']);
    expect(seen.achievement).toEqual(['first-steps']);
    expect(seen.street).toEqual(street.slice(0, 1392));
  });
});
