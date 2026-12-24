// The bumper car (data/bumperCars.ts, systems/Bumpers.ts): what it runs into is thrown off,
// it hardly feels it, it lasts far longer than a car, and a browser throws a car as the server does.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M } from '../src/core/math';
import { SHOPS } from '../src/data/shops';
import { VEHICLES } from '../src/data/vehicles';
import { WORLD_CONFIG } from '../src/data/world';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');
const BUMPER = VEHICLES.find((d) => d.bumper)!;
const start = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
const speed = (v: Vehicle): number => Math.hypot(v.vx, v.vy) / M;

/** `hitter` coming at `ms` m/s at `target`, which stands turned by `turn`, nothing else about. */
function meet(hitter: string, target: string, ms: number, turn = Math.PI / 2, off = 0): { g: Game; a: Vehicle; b: Vehicle } {
  const g = new Game(world, new AudioSynth(), 3);
  g.vehicles = [];
  g.npcs = [];
  const c = Math.cos(start.angle),
    s = Math.sin(start.angle);
  const a = g.spawnVehicle(hitter, start.x, start.y, start.angle);
  const b = g.spawnVehicle(target, start.x + (c * 9 - s * off) * M, start.y + (s * 9 + c * off) * M, start.angle + turn);
  a.driver = 'player';
  a.vx = c * ms * M;
  a.vy = s * ms * M;
  g.rebuildGrids();
  return { g, a, b };
}

/** Steps until they meet; the speeds just before and after the knock. */
function knock(p: { g: Game; a: Vehicle; b: Vehicle }): { before: number; after: number; thrown: number } {
  for (let i = 0; i < 240; i++) {
    const before = speed(p.a);
    p.g.physics.step(1 / 60);
    if (speed(p.b) > 0.5) return { before, after: speed(p.a), thrown: speed(p.b) };
  }
  throw new Error('they never met');
}

/** Which way (radians off the push) a car standing `along` metres further on is thrown. */
function thrownTo(along: number): number {
  const p = meet(BUMPER.id, 'octavia', 12);
  for (const v of [p.a, p.b]) v.place(v.x + Math.cos(start.angle) * along * M, v.y + Math.sin(start.angle) * along * M, v.angle);
  p.g.rebuildGrids();
  p.a.vx = Math.cos(start.angle) * 12 * M;
  p.a.vy = Math.sin(start.angle) * 12 * M;
  knock(p);
  const d = Math.atan2(p.b.vy, p.b.vx) - start.angle;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

describe('the bumper car', () => {
  it('throws a car off fast and hardly slows, where a car stops half dead', () => {
    const k = knock(meet(BUMPER.id, 'octavia', 12));
    const plain = knock(meet('golf', 'octavia', 12));
    expect(k.thrown).toBeGreaterThan(k.before * 1.7);
    expect(k.thrown).toBeGreaterThan(plain.thrown * 2);
    // it feels it: a little
    expect(k.before - k.after).toBeGreaterThan(0.3);
    expect(k.before - k.after).toBeLessThan(k.before * 0.2);
    expect(plain.before - plain.after).toBeGreaterThan(plain.before * 0.4);
  });

  it('moves the car it hit metres away, turning it when hit off its middle', () => {
    const p = meet(BUMPER.id, 'octavia', 12, Math.PI / 2, 1);
    const at = { x: p.b.x, y: p.b.y, angle: p.b.angle };
    for (let i = 0; i < 120; i++) p.g.physics.step(1 / 60);
    const far = Math.hypot(p.b.x - at.x, p.b.y - at.y) / M;
    expect(far).toBeGreaterThan(4);
    expect(far).toBeLessThan(60);
    expect(Math.abs(p.b.angle - at.angle)).toBeGreaterThan(0.3);
  });

  it('throws them off whichever way chance has it, always away from itself', () => {
    const ways = [0, 4, 8, 12, 16, 20, 24, 28].map(thrownTo);
    expect(Math.max(...ways) - Math.min(...ways)).toBeGreaterThan(0.8);
    for (const w of ways) expect(Math.abs(w)).toBeLessThan(1.4);
  });

  it('harms no car: not in the knock, nor in what the one thrown off runs into', () => {
    const p = meet(BUMPER.id, 'octavia', 18);
    const c = Math.cos(start.angle),
      s = Math.sin(start.angle);
    // a row of cars right behind it, to be run into
    const row = [-6, -3, 0, 3, 6].map((o) => p.g.spawnVehicle('golf', p.b.x + (c * 5 - s * o) * M, p.b.y + (s * 5 + c * o) * M, start.angle));
    p.g.rebuildGrids();
    for (let i = 0; i < 180; i++) {
      p.a.input.throttle = 1;
      p.g.time += 1 / 60;
      p.g.physics.step(1 / 60);
    }
    expect(row.some((v) => v.unharmedUntil > 0)).toBe(true);
    for (const v of [p.b, ...row]) {
      expect(v.health).toBe(v.def.health);
      expect(v.dents).toHaveLength(0);
      expect(v.parts).toBe(0);
    }
    // two cars with no bumper car about harm each other as ever
    const o = meet('golf', 'octavia', 12);
    knock(o);
    expect(o.b.health).toBeLessThan(o.b.def.health);
  });

  it('is not thrown about when it is the one run into', () => {
    const p = meet('octavia', BUMPER.id, 12);
    const k = knock(p);
    expect(k.thrown).toBeLessThan(k.before * 0.2);
    // the car that ran into it bounces back
    expect(p.a.vx * Math.cos(start.angle) + p.a.vy * Math.sin(start.angle)).toBeLessThan(0);
  });

  it('shoves a lorry too, and feels that more; two of them meet as equals', () => {
    const car = knock(meet(BUMPER.id, 'octavia', 12));
    const lorry = knock(meet(BUMPER.id, 'atego', 12));
    expect(lorry.thrown).toBeGreaterThan(5);
    expect(lorry.before - lorry.after).toBeGreaterThan(car.before - car.after);
    const twin = knock(meet(BUMPER.id, BUMPER.id, 12, 0));
    expect(twin.thrown).toBeGreaterThan(twin.before * 0.85);
    expect(twin.after).toBeLessThan(twin.before * 0.15);
  });

  it('takes dozens of hard crashes, and shows no dents', () => {
    const crashes = (id: string): number => {
      const { g, a } = meet(id, 'octavia', 0);
      let n = 0;
      while (!a.onFire && n < 1000) {
        g.carDamage.damage(a, 20, null, 'crash');
        n++;
      }
      return n;
    };
    expect(crashes(BUMPER.id)).toBeGreaterThan(crashes('octavia') * 8);
    expect(crashes(BUMPER.id)).toBeLessThan(1000);
    const p = meet(BUMPER.id, 'octavia', 16);
    knock(p);
    expect(p.a.dents).toHaveLength(0);
    expect(p.a.health).toBeLessThan(BUMPER.health);
    expect(p.a.healthFrac).toBeGreaterThan(0.97);
  });

  it('throws a car the same in a browser running ahead as on the server', () => {
    const server = meet(BUMPER.id, 'octavia', 12, 1.1, 0.6),
      browser = meet(BUMPER.id, 'octavia', 12, 1.1, 0.6);
    // damage is the server's alone
    for (const v of [server.a, server.b]) v.health = 1e9;
    for (const v of [browser.a, browser.b]) v.health = 1e9;
    for (let i = 0; i < 120; i++) {
      server.g.physics.step(1 / 60);
      browser.g.physics.predictGroup([browser.a, browser.b], null, 1 / 60, null);
    }
    expect(speed(server.b) + Math.hypot(server.b.x - start.x, server.b.y - start.y) / M).toBeGreaterThan(9);
    for (const k of ['a', 'b'] as const) for (const f of ['x', 'y', 'angle', 'vx', 'vy', 'spin'] as const) expect(browser[k][f], `${k}.${f}`).toBe(server[k][f]);
  });

  it('is sold in the shop for $5000 and never met in traffic', () => {
    const item = SHOPS.flatMap((s) => s.items).find((i) => i.action.do === 'giveVehicle' && i.action.vehicle === BUMPER.id);
    expect(item?.price).toBe(5000);
    expect(BUMPER.trafficWeight + BUMPER.parkedWeight).toBe(0);
  });
});
