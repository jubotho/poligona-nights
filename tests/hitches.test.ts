import { describe, expect, it } from 'vitest';
import type { Game } from '../src/Game';
import { M } from '../src/core/math';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { Vehicle } from '../src/entities/Vehicle';
import { Decks } from '../src/world/Decks';
import { Hitches } from '../src/systems/Hitches';

/** Just enough of a game for the hitches: its vehicles and how they are spawned. */
function rig(): { g: Game; hitches: Hitches; vehicles: Vehicle[] } {
  const vehicles: Vehicle[] = [];
  // a world with no bridges
  const g = { vehicles, world: { decks: new Decks([]) } } as unknown as Game;
  let ids = 1;
  const hitches = new Hitches(g);
  (g as unknown as { spawnVehicle: Game['spawnVehicle'] }).spawnVehicle = (id, x, y, angle) => {
    const v = new Vehicle(ids++, VEHICLE_BY_ID[id]!, '#ffffff');
    v.place(x, y, angle);
    vehicles.push(v);
    hitches.attachTrailer(v);
    return v;
  };
  return { g, hitches, vehicles };
}

const tractors = VEHICLES.filter((v) => v.tows);

describe('articulated lorries', () => {
  it('every tractor unit tows a real trailer that is never driven, parked or sent alone into traffic', () => {
    expect(tractors.length).toBeGreaterThanOrEqual(1);
    for (const t of tractors) {
      const trailer = VEHICLE_BY_ID[t.tows!.trailer]!;
      expect(trailer.towed, t.id).toBeTruthy();
      expect(trailer.trafficWeight + trailer.parkedWeight).toBe(0);
      expect(t.parkedWeight).toBe(0);
    }
  });

  it.each(tractors.map((t) => [t.id] as const))('%s: the trailer stays on the hitch and swings in behind round a corner', (id) => {
    const { g, hitches, vehicles } = rig();
    const tractor = g.spawnVehicle(id, 0, 0, 0);
    const trailer = vehicles.find((v) => v.towedById === tractor.id)!;
    expect(trailer).toBeTruthy();
    expect(trailer.x).toBeLessThan(tractor.x); // straight behind
    tractor.driver = 'player';
    tractor.input.throttle = 0.6;
    const hitch = (): { x: number; y: number } => tractor.localToWorld(-(tractor.def.tows!.at * M), 0);
    const pin = (): { x: number; y: number } => trailer.localToWorld(trailer.halfL - trailer.def.towed!.kingpin * M, 0);
    let lagged = false;
    for (let i = 0; i < 60 * 14; i++) {
      tractor.input.steer = i > 60 * 4 ? -1 : 0; // a left turn after four seconds
      tractor.update(1 / 60);
      hitches.follow(1 / 60);
      const h = hitch(),
        p = pin();
      expect(Math.hypot(h.x - p.x, h.y - p.y) / M).toBeLessThan(0.05);
      const bend = Math.atan2(Math.sin(tractor.angle - trailer.angle), Math.cos(tractor.angle - trailer.angle));
      if (Math.abs(bend) > 0.2) lagged = true;
      expect(Math.abs(bend)).toBeLessThan(Math.PI / 2); // never jack-knifes driving forwards
    }
    expect(lagged).toBe(true);
  });

  it('reversing folds the trailer round, but never through the cab; it lights up as a driven car', () => {
    const { g, hitches, vehicles } = rig();
    const tractor = g.spawnVehicle(tractors[0]!.id, 0, 0, 0);
    const trailer = vehicles.find((v) => v.towedById === tractor.id)!;
    expect(trailer.occupied).toBe(false); // parked: dark
    tractor.driver = 'player';
    let worst = 0;
    for (let i = 0; i < 60 * 12; i++) {
      tractor.input.throttle = -1;
      tractor.input.steer = i < 60 ? 0.3 : 0;
      tractor.update(1 / 60);
      hitches.follow(1 / 60);
      worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(tractor.angle - trailer.angle), Math.cos(tractor.angle - trailer.angle))));
    }
    expect(worst).toBeGreaterThan(0.5);
    expect(worst).toBeLessThan(1.4);
    expect(trailer.occupied).toBe(true); // behind a driven tractor: lit, given way to, never squeezed past
    expect(Math.hypot(trailer.vx, trailer.vy) / M).toBeLessThan(40);
  });

  it('a trailer goes when its tractor goes', () => {
    const { g, hitches, vehicles } = rig();
    const tractor = g.spawnVehicle(tractors[0]!.id, 0, 0, 0);
    tractor.alive = false;
    hitches.follow(1 / 60);
    expect(vehicles.filter((v) => v.alive)).toHaveLength(0);
  });
});
