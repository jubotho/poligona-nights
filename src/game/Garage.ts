import type { Spot } from '../world/RoomPlacement';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';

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
 * A car that burns out is gone.
 */
export class Garage {
  cars: Vehicle[] = [];

  constructor(private readonly g: Game) {}

  reset(): void {
    this.cars = [];
  }

  /** Park a new car of the player's at `at`, moving ambient cars out of the way. */
  give(vehicle: string, at: Spot, color?: string): Vehicle {
    const g = this.g;
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(vehicle, at.x, at.y, at.angle, { color });
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    this.cars.push(v);
    return v;
  }

  snapshot(): GarageCar[] {
    return this.cars.filter((v) => v.alive && !v.wreck).map((v) => ({ vehicle: v.def.id, color: v.color, x: Math.round(v.x), y: Math.round(v.y), angle: v.angle }));
  }

  restore(list: GarageCar[]): void {
    for (const c of list) {
      if (!this.g.world.inBounds(c.x, c.y)) continue;
      this.give(c.vehicle, c, c.color);
    }
  }

  update(): void {
    if (this.cars.some((v) => !v.alive || v.wreck)) this.cars = this.cars.filter((v) => v.alive && !v.wreck);
  }
}
