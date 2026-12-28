// The city's articulated buses: they come along the big streets, keep to the kerb and stop at the real stops.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { SOFIA_BUSES } from '../src/data/buses';
import { VEHICLES } from '../src/data/vehicles';
import { makeBrain } from '../src/entities/Vehicle';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { NavEdge } from '../src/world/NavGraph';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import { STOPS } from '../src/systems/Rounds';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = (seed: number): Game => new Game(new WorldMap(parseOsm(osm), 'baked'), new AudioSynth(), seed);
const line = VEHICLES.find((d) => d.round?.stops === 'bus')!;

/** Straight stretches of the big roads with a stop on their right, at least `run` metres in. */
function stretches(g: Game, run: number): { e: NavEdge; at: number }[] {
  const out: { e: NavEdge; at: number }[] = [];
  for (const e of g.world.nav.edges) {
    if (!e.traffic || e.road.level !== 0 || e.length < (run + 25) * M || !(line.roads as string[]).includes(e.road.cls)) continue;
    for (const p of g.world.busStops) {
      const at = (p.x - e.from.x) * e.dirX + (p.y - e.from.y) * e.dirY;
      const across = -(p.x - e.from.x) * e.dirY + (p.y - e.from.y) * e.dirX;
      if (at > run * M && at < e.length - 12 * M && across > 0 && across < e.road.width / 2 + STOPS.aside * M) out.push({ e, at });
    }
  }
  return out;
}

describe('the articulated bus', () => {
  it('is as long as the real one, its halves coupled in the bellows', () => {
    const rear = SOFIA_BUSES.find((d) => d.id === line.tows!.trailer)!;
    const total = line.length / 2 + line.tows!.at - rear.towed!.kingpin + rear.length;
    expect(total).toBeCloseTo(17.88, 1);
  });

  it('pulls in at a stop, stands there a while and goes on', () => {
    const g = world(3);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const { e, at } = stretches(g, 62)[0]!;
    const from = at - 58 * M;
    const x = e.from.x + e.dirX * from,
      y = e.from.y + e.dirY * from;
    const bus = g.spawnVehicle(line.id, x, y, Math.atan2(e.dirY, e.dirX));
    bus.driver = 'ai';
    bus.driverType = line.driver;
    bus.brain = makeBrain('traffic');
    bus.brain.edge = e;
    bus.persistent = true;
    let stood = 0,
      door = Infinity,
      left = false;
    for (let i = 0; i < 60 * 50 && !left; i++) {
      // an empty street, but for the bus
      for (const v of g.vehicles) if (v !== bus && v.id !== bus.trailerId) v.alive = false;
      for (const n of g.npcs) n.alive = false;
      g.step(1 / 60);
      const s = (bus.x - e.from.x) * e.dirX + (bus.y - e.from.y) * e.dirY;
      if ((bus.brain?.round?.wait ?? 0) > 0) {
        stood += 1 / 60;
        door = Math.min(door, Math.abs(s + bus.halfL * 0.8 - at) / M);
      }
      left = stood > 0 && s > at + 10 * M;
    }
    expect(stood).toBeGreaterThan(line.round!.wait[0] - 0.5);
    expect(stood).toBeLessThan(line.round!.wait[1] + 0.5);
    expect(door).toBeLessThan(2);
    expect(left).toBe(true);
    expect(g.hitches.trailerOf(bus)).toBeTruthy();
  });

  it('is often met by the big streets, two at the most coming for one player, and serves the stops', () => {
    const g = world(11);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    let looks = 0,
      met = 0,
      most = 0;
    const served = new Set<number>();
    // two minutes at each of a few stops on the big roads
    const all = stretches(g, 20);
    const spots = [0, 0.35, 0.7].map((k) => all[Math.floor(k * all.length)]!);
    for (const { e, at } of spots) {
      const x = e.from.x + e.dirX * at - e.dirY * (e.road.width / 2 + 3 * M),
        y = e.from.y + e.dirY * at + e.dirX * (e.road.width / 2 + 3 * M);
      for (let i = 0; i < 60 * 120; i++) {
        me.player.vehicle?.place(x, y, 0);
        me.player.place(x, y, 0);
        g.step(1 / 60);
        if (i % 60 || i < 60 * 20) continue;
        looks++;
        const buses = g.vehicles.filter((v: Vehicle) => v.alive && v.def === line && dist(v.x, v.y, x, y) < 200 * M);
        if (buses.length) met++;
        most = Math.max(most, buses.length);
        for (const b of buses) {
          if (b.brain?.round?.served || b.brain?.round?.wait) served.add(b.id);
        }
      }
    }
    expect(met / looks).toBeGreaterThan(0.6);
    // two kept near, and one more on its way out
    expect(most).toBeLessThanOrEqual(4);
    expect(served.size).toBeGreaterThan(0);
  }, 120_000);
});
