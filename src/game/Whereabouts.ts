import { M, dist } from '../core/math';
import { VEHICLE_BY_ID } from '../data/vehicles';
import type { Slot } from './Slot';

/** Where a player was, as the save keeps it, so they come back there (`game/Whereabouts.ts`). */
export interface SavedPlace {
  x: number;
  y: number;
  angle: number;
  /** The level they were on, when not the ground: a bridge's deck (`Entity.level`). */
  level?: number;
  /** The car of their own they were driving (their home car, or one they bought): they come back behind its wheel. */
  car?: { vehicle: string; color: string };
}

/** A spot kept in a wall (under a plane that flew over a roof) is put out on the nearest street this near (m). */
const OUT_OF_WALLS = 80;
/** A car they bought is the one the garage has just put back this near the place (m). */
const SAME_CAR = 4;

/**
 * Where the player is, for the save, and back there from one: on foot where they stood, at
 * the door of the room they were in, behind the wheel of their own car where they left it.
 * In the shared world the server writes it with the rest of their progress, so a player who
 * closes the page, or a server that starts again, finds them where they were.
 */
export class Whereabouts {
  /** The last place worth coming back to: never one they were knocked out or arrested at. */
  private last: SavedPlace | null = null;

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.last = null;
  }

  /** Where they are now, as a save keeps it (while they are down: where they were before). */
  now(): SavedPlace | null {
    const s = this.s;
    const p = s.player;
    if (p.dead || s.life.downKind) return this.last;
    const room = s.indoors.here;
    if (room) return (this.last = spot(room.outside.x, room.outside.y, room.outside.angle, 0));
    const v = p.vehicle;
    if (!v) return (this.last = spot(p.x, p.y, p.angle, p.level));
    // their own car comes back with them; one taken, or another player's, is left behind
    const own = s.driving === v && (v === s.vehicleUse.homeCar || v === s.vehicleUse.besideCar || s.garage.cars.includes(v));
    return (this.last = { ...spot(v.x, v.y, v.angle, v.level), ...(own ? { car: { vehicle: v.def.id, color: v.color } } : {}) });
  }

  /** Back where a save says, after `Slot.reset` and the garage's cars: a place that will not do is left alone. */
  restore(at: SavedPlace | undefined): void {
    const s = this.s;
    const w = s.g.world;
    if (!at || ![at.x, at.y, at.angle].every(Number.isFinite) || !w.inBounds(at.x, at.y)) return;
    let { x, y } = at;
    // on the bridge's deck they were on, if the map still has it there: whatever stands under it
    const level = w.decks.beside(at.level ?? 0, x, y);
    if (!level && w.isInsideBuilding(x, y)) {
      const out = w.nearestRoad(x, y, OUT_OF_WALLS * M, (r) => r.level === 0);
      if (!out) return;
      x = out.x;
      y = out.y;
    }
    const p = s.player;
    const use = s.vehicleUse;
    // out of the car the new start sat them in
    if (p.vehicle) use.leave(true);
    p.place(x, y, at.angle);
    p.level = level;
    p.vx = p.vy = 0;
    p.lookYaw = at.angle;
    p.aimX = x + Math.cos(at.angle) * 50;
    p.aimY = y + Math.sin(at.angle) * 50;
    s.ui.mapCx = x;
    s.ui.mapCy = y;
    this.last = spot(x, y, at.angle, level);
    const c = at.car;
    if (c && Object.hasOwn(VEHICLE_BY_ID, c.vehicle)) {
      const bought = s.garage.cars.find((v) => v.def.id === c.vehicle && dist(v.x, v.y, x, y) < SAME_CAR * M);
      const car = bought ?? use.moveHomeCar(c.vehicle, c.color, { x, y, angle: at.angle });
      if (car) {
        car.level = level;
        use.enter(car);
      }
    }
    // their second car comes beside them, wherever they come back
    use.parkBesideCar();
  }
}

function spot(x: number, y: number, angle: number, level: number): SavedPlace {
  return { x: Math.round(x), y: Math.round(y), angle: Math.round(angle * 1000) / 1000, ...(level > 0 ? { level } : {}) };
}
