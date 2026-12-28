// The driving school's car: slow, stalling as it pulls away, and at once when a player blows the horn at it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { LEARNER } from '../src/data/learner';
import { TEXT } from '../src/data/text';
import type { Vehicle } from '../src/entities/Vehicle';
import { makeBrain } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const map = new WorldMap(parseOsm(osm), 'baked');

/** A learner in the traffic of a street, a player on foot beside it. */
function lesson(seed: number): { g: Game; me: Slot; v: Vehicle } {
  const g = new Game(map, new AudioSynth(), seed);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  if (me.player.vehicle) me.vehicleUse.leave(true);
  const streets = map.nav.edges.filter((e) => e.traffic && e.road.level === 0 && e.length > 80 * M && e.road.cls === 'tertiary' && e.from.core && e.to.core);
  const e = streets[(seed * 7) % streets.length]!;
  const off = e.road.width / 4;
  const x = e.from.x + e.dirX * 20 * M - e.dirY * off,
    y = e.from.y + e.dirY * 20 * M + e.dirX * off;
  g.clearSpot(x, y);
  const v = g.spawnVehicle('learner', x, y, Math.atan2(e.dirY, e.dirX));
  v.driver = 'ai';
  v.driverType = v.def.driver;
  v.brain = makeBrain('traffic');
  v.persistent = true;
  return { g, me, v };
}

describe('the driving school', () => {
  it('keeps to its own speed, stalls as it pulls away, and gets on all the same', () => {
    let stalls = 0;
    const seen: string[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const { g, me, v } = lesson(seed);
      let top = 0,
        way = 0,
        mine = 0,
        was = 0;
      for (let t = 0; t < 60 * 60; t++) {
        if (t % 60 === 0) me.player.place(v.x - Math.sin(v.angle) * 12 * M, v.y + Math.cos(v.angle) * 12 * M, 0);
        g.step(1 / 60);
        // (another car may shove it for a moment)
        top = Math.max(top, v.speed / M);
        way += (Math.max(0, v.speed) / M) / 60;
        const stall = v.brain?.learner?.stall ?? 0;
        if (stall > 0 && was <= 0) mine++;
        was = stall;
      }
      stalls += mine;
      seen.push(`${seed}: ${mine} stalls, ${Math.round(way)} m, top ${top.toFixed(1)}`);
      expect(top, seen.join(' | ')).toBeLessThan(LEARNER.speed + 2.5);
    }
    if (process.env.SHOW) console.log(seen.join(' | '));
    expect(stalls, seen.join(' | ')).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('stalls when a player blows the horn at it, and they are told once', () => {
    const { g, me, v } = lesson(2);
    for (let t = 0; t < 120; t++) g.step(1 / 60);
    v.brain!.learner!.stall = 0;
    const car = me.vehicleUse.homeCar!;
    car.place(v.x - Math.cos(v.angle) * 9 * M, v.y - Math.sin(v.angle) * 9 * M, v.angle);
    me.player.place(car.x, car.y, 0);
    me.vehicleUse.enter(car);
    const told: string[] = [];
    const notify = me.messages.notify.bind(me.messages);
    me.messages.notify = (text, ...rest) => {
      if (text === TEXT.learner.honked) told.push(text);
      notify(text, ...rest);
    };
    car.hornTimer = 0.6;
    g.step(1 / 60);
    expect(v.brain!.learner!.stall).toBeGreaterThan(1);
    for (let t = 0; t < 60 * 6; t++) {
      car.hornTimer = 0.6;
      g.step(1 / 60);
    }
    expect(told).toHaveLength(1);
  });
});
