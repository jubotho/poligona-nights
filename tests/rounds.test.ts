// The vehicles that go their rounds on the small streets: a dustcart crawls, stops every few
// entrances, and never brings the street to a standstill.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { VEHICLES } from '../src/data/vehicles';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;

describe('vehicles on their rounds', () => {
  it('are never in the mix of the traffic, but in a number of their own', () => {
    for (const d of VEHICLES) if (d.round) expect(d.trafficWeight + d.parkedWeight, d.id).toBe(0);
  });

  it.each(VEHICLES.filter((d) => d.round && d.round.stops !== 'bus').map((d) => [d.id, d] as const))('%s: comes by a small street, stops and goes on, and never sticks', (_id, def) => {
    const g = new Game(new WorldMap(parseOsm(osm), 'baked'), new AudioSynth(), 5);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const streets = g.world.nav.edges.filter((e) => e.traffic && e.road.level === 0 && e.length > 60 * M && def.roads!.includes(e.road.cls as never));
    const still = new Map<number, number>(),
      stops = new Map<number, number>();
    let looks = 0,
      met = 0,
      worst = 0,
      most = 0;
    for (const k of [0.2, 0.5, 0.8]) {
      const e = streets[Math.floor(k * streets.length)]!;
      const x = (e.from.x + e.to.x) / 2 - e.dirY * 9 * M,
        y = (e.from.y + e.to.y) / 2 + e.dirX * 9 * M;
      for (let i = 0; i < 60 * 100; i++) {
        me.player.vehicle?.place(x, y, 0);
        me.player.place(x, y, 0);
        const before = new Map(g.vehicles.map((v) => [v.id, (v.brain?.round?.wait ?? 0) > 0]));
        g.step(1 / 60);
        for (const v of g.vehicles) if (v.def === def && v.alive && (v.brain?.round?.wait ?? 0) > 0 && !before.get(v.id)) stops.set(v.id, (stops.get(v.id) ?? 0) + 1);
        if (i % 60 || i < 60 * 20) continue;
        looks++;
        const near = g.vehicles.filter((v) => v.alive && v.def === def && dist(v.x, v.y, x, y) < 200 * M);
        if (near.length) met++;
        most = Math.max(most, near.length);
        for (const v of near) {
          const s = Math.abs(v.speed) < 0.3 * M && !((v.brain?.round?.wait ?? 0) > 0) ? (still.get(v.id) ?? 0) + 1 : 0;
          still.set(v.id, s);
          worst = Math.max(worst, s);
        }
      }
    }
    if (process.env.SHOW) console.log(JSON.stringify({ id: def.id, met: met / looks, most, worst, stops: [...stops.values()] }));
    expect(met / looks).toBeGreaterThan(0.3);
    expect(Math.max(...stops.values())).toBeGreaterThanOrEqual(2);
    expect(worst).toBeLessThan(30);
  }, 120_000);
});
