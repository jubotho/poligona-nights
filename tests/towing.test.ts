// The tow truck: it takes a car left on the carriageway, to a lot where its owner pays for it;
// an owner who runs back in time keeps it; a truck left empty sets the car down.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { TOWING } from '../src/data/towing';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { Hitches } from '../src/systems/Hitches';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;

/** A player on foot 35 m from their own car, which they left in the lane of a street. */
function left(seed: number, k: number): { g: Game; me: Slot; car: Vehicle; stand: () => void } {
  const g = new Game(new WorldMap(parseOsm(osm), 'baked'), new AudioSynth(), seed);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  const streets = g.world.nav.edges.filter((e) => e.traffic && e.road.level === 0 && e.length > 90 * M && ['residential', 'tertiary'].includes(e.road.cls) && e.from.core && e.to.core);
  const e = streets[Math.floor(k * streets.length)]!;
  const mx = (e.from.x + e.to.x) / 2,
    my = (e.from.y + e.to.y) / 2;
  const off = e.road.width / 2 - 1.1 * M;
  const car = me.vehicleUse.homeCar!;
  if (me.player.vehicle) me.vehicleUse.leave(true);
  me.vehicleUse.besideCar!.alive = false;
  g.clearSpot(mx, my);
  car.place(mx - e.dirY * off, my + e.dirX * off, Math.atan2(e.dirY, e.dirX));
  car.parked = false;
  car.lastUsed = g.time;
  me.vehicleUse.lastCar = car;
  const px = mx + e.dirX * 35 * M - e.dirY * (e.road.width / 2 + 2 * M),
    py = my + e.dirY * 35 * M + e.dirX * (e.road.width / 2 + 2 * M);
  const at = { x: car.x, y: car.y, angle: car.angle };
  const stand = (): void => {
    me.player.place(px, py, 0);
    // the traffic squeezing by may push it off the street: here it stays where it was left
    if (car.towedById) return;
    car.place(at.x, at.y, at.angle);
    car.vx = car.vy = 0;
  };
  return { g, me, car, stand };
}

const truckOf = (g: Game, car: Vehicle): Vehicle | undefined => g.vehicles.find((v) => v.alive && v.def.id === TOWING.vehicle && (v.brain?.target === car.id || v.trailerId === car.id));

describe('the tow truck', () => {
  it('takes a car left on the carriageway to the lot, and its owner pays to drive it out', () => {
    let taken = 0;
    const seen: string[] = [];
    for (const [seed, k] of [[3, 0.3], [4, 0.6], [5, 0.8]] as const) {
      const { g, me, car, stand } = left(seed, k);
      let home = false;
      const at = { x: car.x, y: car.y };
      let raised = 0;
      let t = 0;
      for (; t < 60 * 240 && !g.tow.fee(car); t++) {
        if (home) me.player.place(at.x + 900 * M, at.y, 0);
        else stand();
        g.step(1 / 60);
        const truck = car.towedById ? g.vehicles.find((v) => v.id === car.towedById) : undefined;
        if (truck) raised = Math.max(raised, Hitches.raised(truck, car));
        // it drives off for good only where nobody sees it: the player goes home
        if (truck?.brain?.state === 'leaving' && truck.brain.deployTimer > 6) home = true;
      }
      seen.push(`${seed}: ${Math.round(t / 60)} s, up ${raised.toFixed(2)}, ${Math.round(dist(car.x, car.y, at.x, at.y) / M)} m`);
      if (!g.tow.fee(car)) continue;
      taken++;
      expect(raised).toBeGreaterThan(0.9);
      expect(car.towedById).toBe(0);
      expect(dist(car.x, car.y, at.x, at.y)).toBeGreaterThan(30 * M);
      expect(me.gps.waypoint).toMatchObject({ x: car.x, y: car.y });
      const cash = me.player.cash;
      me.player.place(car.x + 2 * M, car.y, 0);
      me.vehicleUse.enter(car);
      expect(me.player.vehicle).toBe(car);
      expect(cash - me.player.cash).toBe(Math.min(TOWING.fee, cash));
      expect(g.tow.fee(car)).toBe(0);
      expect(me.wanted.level).toBe(0);
    }
    if (process.env.SHOW) console.log(seen.join(' | '));
    expect(taken, seen.join(' | ')).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('goes away empty when the owner runs back before it lifts', () => {
    // on the first of these streets where one comes (the traffic holds some up for long)
    let come: (ReturnType<typeof left> & { truck: Vehicle }) | null = null;
    for (const [seed, k] of [[3, 0.3], [4, 0.6], [5, 0.8]] as const) {
      const at = left(seed, k);
      let truck: Vehicle | undefined;
      for (let t = 0; t < 60 * 180 && truck?.brain?.state !== 'deployed'; t++) {
        at.stand();
        at.g.step(1 / 60);
        truck = truckOf(at.g, at.car);
      }
      if (truck?.brain?.state === 'deployed') {
        come = { ...at, truck };
        break;
      }
    }
    expect(come).not.toBeNull();
    const { g, me, car, truck } = come!;
    me.player.place(car.x, car.y, 0);
    me.vehicleUse.enter(car);
    for (let t = 0; t < 60 * 10; t++) g.step(1 / 60);
    expect(car.towedById).toBe(0);
    expect(truck.trailerId).toBe(0);
    expect(truck.brain?.kind ?? 'traffic').toBe('traffic');
  }, 60_000);

  it('left empty by who took it, sets the car down beside it', () => {
    const { g, me, car } = left(3, 0.3);
    const truck = g.spawnVehicle(TOWING.vehicle, car.x + 3 * M, car.y, car.angle);
    me.player.place(truck.x, truck.y + 3 * M, 0);
    me.vehicleUse.enter(truck);
    expect(g.hitches.load(truck, car)).toBe(true);
    for (let t = 0; t < 60 * 8; t++) g.step(1 / 60);
    expect(g.hitches.aboard(truck, car)).toBe(true);
    me.vehicleUse.leave(true);
    for (let t = 0; t < 60; t++) g.step(1 / 60);
    expect(car.alive).toBe(true);
    expect([car.towedById, truck.trailerId]).toEqual([0, 0]);
    expect(dist(car.x, car.y, truck.x, truck.y)).toBeGreaterThan(2 * M);
  }, 60_000);
});
