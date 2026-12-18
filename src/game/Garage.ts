import { M, dist } from '../core/math';
import { VEHICLE_BY_ID } from '../data/vehicles';
import type { Game } from '../Game';
import type { Spot } from '../world/RoomPlacement';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from './Slot';

/** A bought car as the save keeps it: what it is and where it was left. */
export interface GarageCar {
  vehicle: string;
  color: string;
  x: number;
  y: number;
  angle: number;
}

/**
 * The cars the player bought (a shop's `giveVehicle`). They are the player's own
 * (no theft), never cleared away, and wait where they were last left, across saves.
 * A car that burns out is gone. The save keeps which car and where, not its damage: a
 * car comes back from a save whole, its health full and its dents gone (while the game
 * runs it keeps both, being the same car).
 */
export class Garage {
  cars: Vehicle[] = [];

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.cars = [];
  }

  /** Park a new car of the player's at `at`, moving ambient cars out of the way. */
  give(vehicle: string, near: Spot, color?: string): Vehicle {
    const s = this.s;
    // never on top of a car that stays (a player's, another one given here)
    const at = freeSpotNear(s.g, near);
    s.g.clearSpot(at.x, at.y);
    const v = s.g.spawnVehicle(vehicle, at.x, at.y, at.angle, { color, owner: s.id });
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    this.cars.push(v);
    return v;
  }

  /** In the shared world the cars live on the game server: what it says they are (what the browser saves). */
  told: GarageCar[] | null = null;

  snapshot(): GarageCar[] {
    if (this.told) return this.told;
    return this.cars.filter((v) => v.alive && !v.wreck).map((v) => ({ vehicle: v.def.id, color: v.color, x: Math.round(v.x), y: Math.round(v.y), angle: v.angle }));
  }

  /** Which cars these are, not where they stand: it changes when one is bought or burns out. */
  roster(): string {
    let ids = '';
    for (const v of this.cars) if (v.alive && !v.wreck) ids += `${v.id},`;
    return ids;
  }

  restore(list: GarageCar[]): void {
    // a save may come from the network: only real cars, in the district, not too many
    for (const c of list.slice(0, 24)) {
      if (!c || typeof c.vehicle !== 'string' || !Object.hasOwn(VEHICLE_BY_ID, c.vehicle) || typeof c.color !== 'string' || c.color.length > 32 || !Number.isFinite(c.angle) || !this.s.g.world.inBounds(c.x, c.y)) continue;
      this.give(c.vehicle, c, c.color);
    }
  }

  update(): void {
    if (this.cars.some((v) => !v.alive || v.wreck)) this.cars = this.cars.filter((v) => v.alive && !v.wreck);
  }
}

/**
 * `at`, or the nearest parking spot to it where no car that stays stands (a player's own,
 * one given there before): a home car, a car bought or won is never put inside another.
 */
export function freeSpotNear(g: Game, at: Spot): Spot {
  const taken = (x: number, y: number): boolean => g.vehicles.some((o) => o.alive && o.persistent && dist(o.x, o.y, x, y) < 6 * M);
  if (!taken(at.x, at.y)) return at;
  let best: Spot | null = null,
    bestD = 160 * M;
  // of the places near it only: a city has hundreds of thousands
  for (const p of g.traffic.spotsNear(at.x, at.y, bestD)) {
    const d = dist(p.x, p.y, at.x, at.y);
    if (d < bestD && !taken(p.x, p.y)) {
      bestD = d;
      best = p;
    }
  }
  return best ?? at;
}
