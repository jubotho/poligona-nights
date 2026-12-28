// The ambulance: it hurries to a hospital with its siren on, stands there and drives off; who
// drives ahead of it and keeps its way clear is paid, once.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { AMBULANCE } from '../src/data/ambulance';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const map = new WorldMap(parseOsm(osm), 'baked');

function play(seed: number): { g: Game; me: Slot } {
  const g = new Game(map, new AudioSynth(), seed);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  return { g, me };
}

describe('the ambulance', () => {
  it('sets off with its siren on, comes to a hospital and stands there with it off', () => {
    const seen: string[] = [];
    let there = 0;
    // (the traffic holds some up for long: two that arrive are enough)
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      if (there >= 2) break;
      const { g, me } = play(seed);
      if (me.player.vehicle) me.vehicleUse.leave(true);
      for (let t = 0; t < 60 * 130 && !g.ambulances.runs.length; t++) g.step(1 / 60);
      const run = g.ambulances.runs[0]!;
      expect(run, `seed ${seed}`).toBeDefined();
      const { v } = run;
      expect(v.sirenOn).toBe(true);
      const from = dist(v.x, v.y, v.brain!.goalX, v.brain!.goalY) / M;
      let t = 0;
      for (; t < 60 * 300 && v.alive && !run.there; t++) {
        // the player keeps behind it, out of its way, so the streets round it live
        if (t % 60 === 0) me.player.place(v.x - Math.cos(v.angle) * 40 * M + 30 * M, v.y - Math.sin(v.angle) * 40 * M + 30 * M, 0);
        g.step(1 / 60);
      }
      seen.push(`${seed}: ${Math.round(from)} m in ${Math.round(t / 60)} s, left ${Math.round(dist(v.x, v.y, v.brain?.goalX ?? 0, v.brain?.goalY ?? 0) / M)}`);
      if (!run.there) continue;
      there++;
      expect(v.sirenOn).toBe(false);
      for (let k = 0; k < 60 * (AMBULANCE.stands + 2); k++) g.step(1 / 60);
      expect(v.brain?.kind).toBe('traffic');
      expect(v.persistent).toBe(false);
    }
    if (process.env.SHOW) console.log(seen.join(' | '));
    expect(there, seen.join(' | ')).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('is worn by the traffic on its way, and finished off only by a player', () => {
    const { g, me } = play(5);
    for (let t = 0; t < 60 * 130 && !g.ambulances.runs.length; t++) g.step(1 / 60);
    const { v } = g.ambulances.runs[0]!;
    for (let k = 0; k < 50; k++) g.carDamage.damage(v, 40, null, 'crash');
    expect(v.onFire).toBe(false);
    expect(v.health).toBeGreaterThan(0);
    for (let k = 0; k < 50; k++) g.carDamage.damage(v, 40, me, 'crash');
    expect(v.onFire).toBe(true);
  }, 60_000);

  it('pays a driver who keeps ahead of it, once', () => {
    const paid: number[] = [];
    // (one held up by the traffic all along pays nobody: another street then)
    for (const seed of [5, 1, 2, 3]) {
      if (paid.length) break;
      const { g, me } = play(seed);
      for (let t = 0; t < 60 * 130 && !g.ambulances.runs.length; t++) g.step(1 / 60);
      const { v } = g.ambulances.runs[0]!;
      const car = me.vehicleUse.homeCar!;
      if (!me.player.vehicle) {
        me.player.place(car.x, car.y, 0);
        me.vehicleUse.enter(car);
      }
      me.bus.on('CASH_CHANGED', ({ delta }) => delta === AMBULANCE.escort.reward && paid.push(delta));
      for (let t = 0; t < 60 * 90 && v.alive && g.ambulances.runs.length; t++) {
        // the hero's car a little ahead, going its way
        car.place(v.x + Math.cos(v.angle) * 30 * M, v.y + Math.sin(v.angle) * 30 * M, v.angle);
        car.vx = Math.cos(v.angle) * 10 * M;
        car.vy = Math.sin(v.angle) * 10 * M;
        car.speed = 10 * M;
        g.step(1 / 60);
      }
    }
    expect(paid).toEqual([AMBULANCE.escort.reward]);
  }, 60_000);
});
