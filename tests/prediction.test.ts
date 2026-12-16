// A browser of the shared world moves the cars near it ahead of the game server with
// `PhysicsSystem.predictGroup`. That must be the server's own physics: the same cars, the
// same knocks, the same result, only nothing damaged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M, Rng } from '../src/core/math';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { WORLD_CONFIG } from '../src/data/world';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
const TRACTOR = Object.values(VEHICLE_BY_ID).find((d) => d.tows)!.id;
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

/** A car driven at full throttle into a parked one ahead of it, on the boulevard, nothing else about. */
function crash(): { g: Game; a: Vehicle; b: Vehicle } {
  const g = new Game(world, new AudioSynth(), 3);
  g.vehicles = [];
  g.npcs = [];
  const at = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
  const a = g.spawnVehicle('m5', at.x, at.y, at.angle);
  const b = g.spawnVehicle('m5', at.x + Math.cos(at.angle) * 14 * M, at.y + Math.sin(at.angle) * 14 * M, at.angle + 0.4);
  a.driver = 'player';
  a.input.throttle = 1;
  g.rebuildGrids();
  return { g, a, b };
}

describe('moving cars ahead of the server', () => {
  it('drives and knocks cars just as the server does, and damages nothing', () => {
    const server = crash(),
      browser = crash();
    let met = 0;
    for (let i = 0; i < 150; i++) {
      server.g.physics.step(1 / 60);
      browser.g.physics.predictGroup([browser.a, browser.b], null, 1 / 60, null);
      if (Math.hypot(server.a.x - server.b.x, server.a.y - server.b.y) < 6 * M) met++;
    }
    expect(met).toBeGreaterThan(0);
    for (const k of ['a', 'b'] as const) {
      const s = server[k],
        c = browser[k];
      expect(Math.hypot(s.x - c.x, s.y - c.y)).toBeLessThan(0.05 * M);
      expect(Math.abs(s.angle - c.angle)).toBeLessThan(0.01);
    }
    // the parked one was pushed: it is not where it stood
    const at = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    const stood = { x: at.x + Math.cos(at.angle) * 14 * M, y: at.y + Math.sin(at.angle) * 14 * M };
    expect(Math.hypot(browser.b.x - stood.x, browser.b.y - stood.y)).toBeGreaterThan(1 * M);
    expect(browser.a.health).toBe(browser.a.def.health);
    expect(browser.b.health).toBe(browser.b.def.health);
    expect(server.b.health).toBeLessThan(server.b.def.health);
  });

  /** How far apart the two sides are, over every car: 0 when they are the same to the last digit. */
  const apart = (server: Vehicle[], browser: Vehicle[]): number =>
    Math.max(...server.map((s, i) => {
      const c = browser[i]!;
      return Math.max(Math.abs(s.x - c.x), Math.abs(s.y - c.y), Math.abs(s.angle - c.angle), Math.abs(s.vx - c.vx), Math.abs(s.vy - c.vy), Math.abs(s.spin - c.spin));
    }));
  /** The same scene twice: the server's (stepped whole) and the browser's (its cars moved ahead as a group, handed over in another order). */
  const twice = (build: (g: Game) => Vehicle[], steps: number, each?: (server: Vehicle[], browser: Vehicle[], i: number) => void): number => {
    const make = (): { g: Game; cars: Vehicle[] } => {
      const g = new Game(world, new AudioSynth(), 3);
      g.vehicles = [];
      g.npcs = [];
      const cars = build(g);
      // damage is the server's alone and would change how a car drives: out of the comparison
      for (const v of g.vehicles) v.health = 1e9;
      g.rebuildGrids();
      return { g, cars };
    };
    const server = make(),
      browser = make();
    const group = [...browser.g.vehicles].reverse();
    let worst = 0;
    for (let i = 0; i < steps; i++) {
      server.g.physics.step(1 / 60);
      browser.g.physics.predictGroup(group, null, 1 / 60, null);
      worst = Math.max(worst, apart(server.g.vehicles, browser.g.vehicles));
      each?.(server.cars, browser.cars, i);
    }
    return worst;
  };
  const start = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
  const along = (d: number, side = 0): { x: number; y: number } => ({
    x: start.x + Math.cos(start.angle) * d * M - Math.sin(start.angle) * side * M,
    y: start.y + Math.sin(start.angle) * d * M + Math.cos(start.angle) * side * M,
  });
  const driven = (v: Vehicle, steer = 0): Vehicle => {
    v.driver = 'player';
    v.input.throttle = 1;
    v.input.steer = steer;
    return v;
  };

  it('a parked car hit from both ends at once: the same on both sides, step for step', () => {
    // the parked one has the lowest id, as parked cars do (they are there first)
    let woke = false;
    const worst = twice(
      (g) => {
        const a = g.spawnVehicle('m5', along(0).x, along(0).y, start.angle);
        const b = driven(g.spawnVehicle('m5', along(-5.2).x, along(-5.2).y, start.angle));
        const c = driven(g.spawnVehicle('m5', along(5.2).x, along(5.2).y, start.angle + Math.PI));
        for (const v of [b, c]) {
          v.vx = Math.cos(v.angle) * 20 * M;
          v.vy = Math.sin(v.angle) * 20 * M;
        }
        return [a, b, c];
      },
      90,
      (server) => (woke ||= Math.hypot(server[0]!.vx, server[0]!.vy) > 1 * M),
    );
    expect(woke).toBe(true);
    expect(worst).toBe(0);
  });

  it('heaps of cars, standing and driven mixed: the same on both sides, step for step', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let moved = 0;
      const worst = twice(
        (g) => {
          const rng = new Rng(seed); // the same heap on both sides
          const cars: Vehicle[] = [];
          const n = 7 + (seed % 4);
          for (let i = 0; i < n; i++) {
            const at = along((i % 4) * 5.5 - 8, Math.floor(i / 4) * 2.6 - 2.6 + rng.range(-0.3, 0.3));
            const v = g.spawnVehicle('m5', at.x, at.y, start.angle + rng.range(-0.5, 0.5) + (rng.chance(0.4) ? Math.PI : 0));
            if (rng.chance(0.5)) {
              driven(v, rng.range(-1, 1));
              v.vx = Math.cos(v.angle) * 12 * M;
              v.vy = Math.sin(v.angle) * 12 * M;
            }
            cars.push(v);
          }
          return cars;
        },
        120,
        (server) => (moved = Math.max(moved, ...server.map((v) => Math.hypot(v.vx, v.vy)))),
      );
      expect(moved, `heap ${seed}`).toBeGreaterThan(1 * M);
      expect(worst, `heap ${seed}`).toBe(0);
    }
  });

  it('a lorry with its trailer into a standing car: the same on both sides', () => {
    let pushed = 0;
    const worst = twice(
      (g) => {
        const lorry = driven(g.spawnVehicle(TRACTOR, along(0).x, along(0).y, start.angle));
        const car = g.spawnVehicle('m5', along(16).x, along(16).y, start.angle + 0.5);
        expect(lorry.trailerId).toBeGreaterThan(0);
        return [lorry, car];
      },
      240,
      (server) => (pushed = Math.max(pushed, Math.hypot(server[1]!.vx, server[1]!.vy))),
    );
    expect(pushed).toBeGreaterThan(1 * M);
    expect(worst).toBe(0);
  });

  it('a player\'s car crossing from the road onto grass: the same on both sides', () => {
    // across the boulevard, the first ground off the paving
    let side = 0;
    for (const dir of [1, -1]) {
      for (let d = 4; d < 80 && !side; d += 2) {
        const ground = world.groundAt(along(0, dir * d).x, along(0, dir * d).y);
        if (!['road', 'parking', 'commercial', 'industrial', 'plaza', 'ground'].includes(ground)) side = dir;
      }
      if (side) break;
    }
    expect(side).not.toBe(0);
    const grips = new Set<number>();
    const worst = twice(
      (g) => [driven(g.spawnVehicle('m5', along(0).x, along(0).y, start.angle + (side * Math.PI) / 2))],
      300,
      (server, browser) => {
        grips.add(server[0]!.surface);
        expect(browser[0]!.surface).toBe(server[0]!.surface);
      },
    );
    expect([...grips].sort()).toEqual([0.7, 1]);
    expect(worst).toBe(0);
  });
});

