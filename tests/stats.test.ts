// The player's stats: counted where the world is stepped (game/Tally.ts), kept in the
// save (old saves moved over), told to a browser as what changed (net/statsTold.ts),
// and shown on the stats page (data/stats.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { emptyStats, parseSave } from '../src/core/SaveSystem';
import { NET } from '../src/data/net';
import type { SaveStats } from '../src/core/SaveSystem';
import { STAT_PAGE } from '../src/data/stats';
import { VEHICLES } from '../src/data/vehicles';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { BY_VEHICLE, STAT_KEYS, kindOf, knownStat } from '../src/game/Tally';
import { streetKey } from '../src/world/Sights';
import { StatsSender, applyStatsTold } from '../src/net/statsTold';
import { shownRow } from '../src/render/hud/StatsPage';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;

function play(): { g: Game; me: Slot } {
  const g = new Game(new WorldMap(parseOsm(osm), 'baked'), new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  return { g, me };
}

function run(g: Game, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) {
    g.step(1 / 60);
    for (const s of g.slots) s.input.endFrame();
  }
}

/** Every key counted is one `STAT_KEYS` / `BY_VEHICLE` names. */
function allKnown(stats: SaveStats): void {
  for (const map of ['n', 'best', 'seen'] as const) for (const k of Object.keys(stats[map])) expect(knownStat(map, k), `${map}.${k}`).toBe(true);
}

describe('counting', () => {
  it('counts driving by model, kind and usual driver, the top speed, the neighbourhood and the streets', () => {
    const { g, me } = play();
    const car = me.player.vehicle!;
    expect(car).toBeTruthy();
    me.input.hold('up');
    run(g, 6);
    const n = me.stats.n;
    expect(n.drive).toBeGreaterThan(10);
    expect(n[`drive.def.${car.def.id}`]).toBeCloseTo(n.drive, 5);
    expect(n[`drive.kind.${kindOf(car.def)}`]).toBeCloseTo(n.drive, 5);
    expect(n[`drive.of.${car.def.driver}`]).toBeCloseTo(n.drive, 5);
    expect(n.walk ?? 0).toBe(0);
    expect(n.time).toBeCloseTo(6, 1);
    expect(me.stats.best.speed).toBeGreaterThan(10);
    expect(me.stats.seen.district?.length).toBe(1);
    // a street by its name in its neighbourhood, kept short
    expect(me.stats.seen.street?.length).toBeGreaterThan(0);
    for (const k of me.stats.seen.street!) expect(k).toMatch(/^[0-9a-z]{1,7}$/);
    expect(streetKey('бул. Цариградско шосе', 'a')).not.toBe(streetKey('бул. Цариградско шосе', 'b'));
    allKnown(me.stats);
  });

  it('counts walking, and not a body carried across the map', () => {
    const { g, me } = play();
    me.input.hold('up', false);
    run(g, 0.5);
    me.vehicleUse.leave(true);
    run(g, 0.5);
    const drove = me.stats.n.drive ?? 0;
    me.input.hold('up');
    run(g, 3);
    const walked = me.stats.n.walk ?? 0;
    expect(walked).toBeGreaterThan(2);
    // out of hospital, say: carried, not walked
    me.player.place(me.player.x + 500 * M, me.player.y, 0);
    run(g, 1 / 60);
    expect(me.stats.n.walk).toBeLessThan(walked + 1);
    expect(me.stats.n.drive ?? 0).toBe(drove);
  });

  it('counts a car blown up by this player, and the police lost', () => {
    const { g, me } = play();
    const other = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    const car = g.vehicles.find((v) => v.alive && v !== me.player.vehicle && v !== other.player.vehicle)!;
    g.broadcast('VEHICLE_DESTROYED', { vehicle: car, byPlayer: true, by: me.id });
    expect(me.stats.n.blown).toBe(1);
    expect(me.stats.n[`blown.def.${car.def.id}`]).toBe(1);
    expect(other.stats.n.blown ?? 0).toBe(0);
    me.bus.emit('POLICE_ESCAPED', { level: 3 });
    me.bus.emit('POLICE_ESCAPED', { level: 2 });
    expect(me.stats.n.escapes).toBe(2);
    expect(me.stats.best.escape).toBe(3);
  });

  it('counts a wheelie on a motorbike', () => {
    const { g, me } = play();
    me.vehicleUse.leave(true);
    const bike = g.spawnVehicle('r1', me.player.x, me.player.y, me.player.angle);
    me.vehicleUse.enter(bike);
    expect(me.driving).toBe(bike);
    me.input.hold('up');
    run(g, 2);
    expect(me.stats.n.wheelies).toBeGreaterThanOrEqual(1);
    expect(me.stats.best.wheelieTime).toBeGreaterThanOrEqual(0.5);
    expect(me.stats.n['drive.kind.bike']).toBeGreaterThan(0);
    allKnown(me.stats);
  });

  it('counts a flight: up, how high, how long, and a gentle landing; flying is not driving, a hop no flight', () => {
    const { g, me } = play();
    me.vehicleUse.leave(true);
    const plane = g.spawnVehicle('c172', me.player.x, me.player.y, me.player.angle);
    me.vehicleUse.enter(plane);
    const f = plane.flight!;
    // already in the air when taken: no take-off
    f.z = 150 * M;
    f.lever = 0.8;
    plane.vx = Math.cos(plane.angle) * 160 / 3.6 * M;
    plane.vy = Math.sin(plane.angle) * 160 / 3.6 * M;
    plane.speed = 160 / 3.6 * M;
    run(g, 2);
    expect(me.stats.n.takeoffs ?? 0).toBe(0);
    expect(me.stats.n.air).toBeCloseTo(2, 1);
    expect(me.stats.n.fly).toBeGreaterThan(50);
    expect(me.stats.n['fly.def.c172']).toBe(me.stats.n.fly);
    expect(me.stats.n.drive ?? 0).toBe(0);
    expect(me.stats.best.height).toBeGreaterThan(140);
    expect(me.stats.seen.district).toBeUndefined();
    f.z = 0.5 * M;
    f.vz = -1.5 * M;
    f.lever = 0.2;
    run(g, 1);
    expect(f.z).toBe(0);
    expect(me.stats.n.landings).toBe(1);
    // a hop off the ground, too slow to fly: neither a take-off nor a landing
    f.z = 1 * M;
    f.vz = -1.5 * M;
    f.lever = 0;
    plane.vx = Math.cos(plane.angle) * 80 / 3.6 * M;
    plane.vy = Math.sin(plane.angle) * 80 / 3.6 * M;
    plane.speed = 80 / 3.6 * M;
    run(g, 1);
    expect(f.z).toBe(0);
    expect(me.stats.n.takeoffs ?? 0).toBe(0);
    expect(me.stats.n.landings).toBe(1);
    f.z = 12 * M;
    run(g, 1 / 60);
    expect(me.stats.n.takeoffs).toBe(1);
    allKnown(me.stats);
  });

  it('a kind for every vehicle', () => {
    const kinds = new Set(VEHICLES.map(kindOf));
    expect([...kinds].sort()).toEqual(['bike', 'car', 'lorry', 'plane']);
  });
});

describe('the save', () => {
  const save = (stats: unknown): SaveStats => parseSave({ version: 1, cash: 0, stats })!.stats;

  it('moves the counters of an old save over', () => {
    const s = save({ vehiclesStolen: 3, missionsCompleted: 2, jobsCompleted: 5, distanceDriven: 1234.5, timesWipedOut: 1, timesArrested: 4, playTime: 600, cashEarned: 900 });
    expect(s.n).toEqual({ taken: 3, missions: 2, jobs: 5, drive: 1234.5, hospital: 1, arrested: 4, time: 600, cash: 900 });
  });

  it('keeps only counts and names of the right shape', () => {
    const s = save({ n: { walk: 10, bad: 'x', neg: -1, inf: Infinity }, best: { speed: 120 }, seen: { street: ['ул. Х', 'ул. Х', 7, ''], bad: 'x' } });
    expect(s).toEqual({ n: { walk: 10 }, best: { speed: 120 }, seen: { street: ['ул. Х'] } });
    expect(save('nope')).toEqual(emptyStats());
  });

  it('the largest it keeps still goes to the server whole on joining', () => {
    const key = (i: number): string => `drive.def.${'x'.repeat(50)}${i}`.slice(-60);
    const many = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [key(i), 123456789.123]));
    const names = Array.from({ length: 60000 }, (_, i) => `${i}`.padStart(40, 'ж'));
    const s = save({ n: many, best: many, seen: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`kind${k}`, names])) });
    const json = JSON.stringify({ t: 'join', name: 'x'.repeat(40), save: { version: 1, cash: 1e9, stats: s }, touch: false });
    // as the line carries it (UTF-8), with room for the rest of a save
    expect(new TextEncoder().encode(json).length).toBeLessThan(NET.maxMessage * 0.85);
  });
});

describe('telling a browser', () => {
  it('tells all of them first, then only what changed, and the browser ends up with the same', () => {
    const stats: SaveStats = { n: { walk: 12.34, drive: 100 }, best: { speed: 88 }, seen: { district: ['a'] } };
    const tell = new StatsSender();
    let mine = emptyStats();
    const first = tell.tell(stats)!;
    expect(first.all).toBe(true);
    mine = applyStatsTold(mine, first);
    expect(mine).toEqual({ n: { walk: 12.3, drive: 100 }, best: { speed: 88 }, seen: { district: ['a'] } });
    expect(tell.tell(stats)).toBeNull();

    stats.n.walk += 5;
    stats.seen.district.push('b');
    stats.seen.street = ['ул. Х'];
    const next = tell.tell(stats)!;
    expect(next).toEqual({ n: { walk: 17.3 }, seen: { district: ['b'], street: ['ул. Х'] } });
    mine = applyStatsTold(mine, next);
    expect(mine.seen).toEqual(stats.seen);
    expect(mine.n.walk).toBe(17.3);

    // a fresh start: all of them again, in place of what the browser had
    const again = tell.tell({ n: { walk: 1 }, best: {}, seen: {} })!;
    expect(again.all).toBe(true);
    expect(applyStatsTold(mine, again)).toEqual({ n: { walk: 1 }, best: {}, seen: {} });
  });

  it('the whole stats of a server of an older build are taken, never dropped', () => {
    const old = { vehiclesStolen: 2, distanceDriven: 500, playTime: 60 };
    expect(applyStatsTold(emptyStats(), old as never).n).toEqual({ taken: 2, drive: 500, time: 60 });
  });
});

describe('the stats page', () => {
  it('every row names a key that is counted', () => {
    for (const g of STAT_PAGE)
      for (const row of g.rows) {
        if ('n' in row) expect(knownStat('n', row.n), row.n).toBe(true);
        else if ('best' in row) expect(knownStat('best', row.best), row.best).toBe(true);
        else if ('seen' in row) expect(knownStat('seen', row.seen), row.seen).toBe(true);
        else expect(knownStat('n', row.most), row.most).toBe(true);
      }
    expect(knownStat('n', 'drive.def.nope')).toBe(false);
    expect(knownStat('n', 'drive.kind.boat')).toBe(false);
    expect(knownStat('n', 'walk.kind.car')).toBe(false);
    expect(BY_VEHICLE.every((k) => (STAT_KEYS.n as readonly string[]).includes(k))).toBe(true);
  });

  it('shows every row, and names the model driven most', () => {
    const stats: SaveStats = { n: { 'drive.def.police': 5000, 'drive.def.nope': 100, time: 3720 }, best: { stars: 4 }, seen: { district: ['a', 'b'] } };
    for (const g of STAT_PAGE) for (const row of g.rows) expect(shownRow(row, stats)).toBeTruthy();
    const rows = STAT_PAGE.flatMap((g) => g.rows);
    expect(shownRow(rows.find((r) => 'most' in r)!, stats)).toBe('Полицейска кола');
    expect(shownRow(rows.find((r) => 'n' in r && r.n === 'time')!, stats)).toBe('1 ч 2 мин');
    expect(shownRow(rows.find((r) => 'best' in r && r.best === 'stars')!, stats)).toBe('★★★★');
    expect(shownRow(rows.find((r) => 'seen' in r && r.seen === 'district')!, stats)).toMatch(/^2 \/ \d+$/);
  });
});
