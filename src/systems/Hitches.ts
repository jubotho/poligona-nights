import type { Game } from '../Game';
import { M } from '../core/math';
import { DECKS } from '../data/decks';
import { TOWING } from '../data/towing';
import type { VehicleDef } from '../data/vehicles';
import { getVehicle } from '../data/vehicles';
import type { Vehicle } from '../entities/Vehicle';

/** Further than this (m) from its hitch, a trailer is coupled again straight behind (spawned, or moved by a script). */
const RECOUPLE = 3;
/** The most a trailer folds against its tractor (radians): reversing pushes it round no further. */
const MAX_BEND = 1.35;

/**
 * Articulated lorries: a tractor unit (`tows` in its data) pulls a trailer (`towed`)
 * that is a vehicle of its own, so it collides and is drawn like any other. A trailer
 * is never driven: each step, after the tractors moved, it swings in behind its
 * tractor's hitch, its axles following the kingpin like a real one round a corner.
 * The two know each other by id, so the coupling can be saved and sent.
 *
 * A truck with a flat bed (`carries`) and the car on it know each other the same way: lifted
 * (`load`), the car glides onto the bed and stays there; the truck gone, burning or left by its
 * driver, it is set down behind it.
 */
export class Hitches {
  private readonly byId = new Map<number, Vehicle>();

  constructor(private readonly g: Game) {}

  /** Where a tractor's trailer stands when it is straight behind: its centre (world px). */
  static trailerSpot(def: VehicleDef, x: number, y: number, angle: number): { x: number; y: number } | null {
    if (!def.tows) return null;
    const t = getVehicle(def.tows.trailer);
    const back = (def.tows.at + t.length / 2 - (t.towed?.kingpin ?? 0)) * M;
    return { x: x - Math.cos(angle) * back, y: y - Math.sin(angle) * back };
  }

  /** Metres from a vehicle's centre back to its rear end, or to its trailer's (for the camera). */
  static reachBehind(def: VehicleDef): number {
    if (!def.tows) return def.length / 2;
    const t = getVehicle(def.tows.trailer);
    return def.tows.at + t.length - (t.towed?.kingpin ?? 0);
  }

  /** A tractor unit just spawned: its trailer appears coupled behind it. */
  attachTrailer(tractor: Vehicle): Vehicle | null {
    const tows = tractor.def.tows;
    if (!tows) return null;
    const p = Hitches.trailerSpot(tractor.def, tractor.x, tractor.y, tractor.angle)!;
    const trailer = this.g.spawnVehicle(tows.trailer, p.x, p.y, tractor.angle, { level: tractor.level });
    tractor.trailerId = trailer.id;
    trailer.towedById = tractor.id;
    return trailer;
  }

  /** After the vehicles moved: every trailer follows its tractor; one whose tractor is gone goes too. */
  follow(dt: number): void {
    const g = this.g;
    this.byId.clear();
    for (const v of g.vehicles) if (v.alive && (v.trailerId || v.towedById)) this.byId.set(v.id, v);
    for (const t of this.byId.values()) {
      if (!t.towedById) continue;
      const tractor = this.byId.get(t.towedById);
      if (!t.def.towed) {
        if (tractor?.trailerId === t.id && tractor.driver !== 'none' && !tractor.wreck && !tractor.onFire) this.lift(tractor, t, dt);
        else this.setDown(tractor ?? null, t);
        continue;
      }
      if (!tractor || tractor.trailerId !== t.id) {
        t.alive = false;
        continue;
      }
      this.swing(tractor, t, dt);
    }
    // what a truck carried is gone from the world: its bed is free
    for (const v of this.byId.values()) if (v.trailerId && !this.byId.get(v.trailerId)) v.trailerId = 0;
  }

  /** A truck with a free bed takes a car: from here on it moves with it (`lift`). False when it cannot. */
  load(truck: Vehicle, car: Vehicle): boolean {
    if (!truck.def.carries || truck.trailerId || car.towedById || car.trailerId || car.level !== truck.level) return false;
    truck.trailerId = car.id;
    car.towedById = truck.id;
    car.parked = false;
    car.vx = car.vy = car.spin = 0;
    return true;
  }

  /** The car a truck lifts stands on its bed. */
  aboard(truck: Vehicle, car: Vehicle): boolean {
    const at = Hitches.bed(truck);
    return Math.hypot(car.x - at.x, car.y - at.y) < 0.05 * M;
  }

  /** What a truck carries is no longer coupled to it, and stands where it is. */
  unload(truck: Vehicle): void {
    const car = this.trailerOf(truck);
    truck.trailerId = 0;
    if (car) car.towedById = 0;
  }

  /** The car a truck carries is set down behind it (a trailer stays coupled). */
  putDown(car: Vehicle): void {
    if (car.towedById && !car.def.towed) this.setDown(this.g.vehicles.find((v) => v.id === car.towedById && v.alive) ?? null, car);
  }

  /** The middle of a truck's bed (world px). */
  static bed(truck: Vehicle): { x: number; y: number } {
    return truck.localToWorld((truck.def.carries?.at ?? 0) * M, 0);
  }

  /** How high above the road a car stands that a truck lifts or carries (m), from where it is over the bed: for the view. */
  static raised(truck: Vehicle, car: Vehicle): number {
    const bed = truck.def.carries;
    if (!bed) return 0;
    const at = Hitches.bed(truck);
    const off = Math.hypot(car.x - at.x, car.y - at.y) / M;
    // up at once beside the truck, over the edge of the bed, and down onto it
    const up = Math.min(1, Math.max(0, (3 - off) / 0.8));
    return up * (bed.height + 0.35 * Math.min(1, off / 0.6));
  }

  /** A car on its way onto the bed, or riding on it. */
  private lift(truck: Vehicle, car: Vehicle, dt: number): void {
    const at = Hitches.bed(truck);
    const dx = at.x - car.x,
      dy = at.y - car.y;
    const d = Math.hypot(dx, dy);
    // along the truck, whichever way it already faces
    let turn = Math.atan2(Math.sin(truck.angle - car.angle), Math.cos(truck.angle - car.angle));
    if (Math.abs(turn) > Math.PI / 2) turn -= Math.sign(turn) * Math.PI;
    const step = TOWING.lift.speed * M * dt,
      most = TOWING.lift.turn * dt;
    const rides = Math.abs(truck.speed) > 0.5 * M || d <= step;
    const k = rides ? 1 : step / d;
    car.x += dx * k;
    car.y += dy * k;
    car.angle += rides ? turn : Math.max(-most, Math.min(most, turn));
    car.vx = truck.vx;
    car.vy = truck.vy;
    car.speed = car.spin = car.omega = 0;
    car.level = truck.level;
    car.lx = car.x;
    car.ly = car.y;
  }

  /** The car is off the truck: behind it, or beside it where a wall is behind. */
  private setDown(truck: Vehicle | null, car: Vehicle): void {
    car.towedById = 0;
    car.vx = car.vy = 0;
    if (!truck) return;
    if (truck.trailerId === car.id) truck.trailerId = 0;
    const back = truck.halfL + car.halfL + 0.6 * M,
      side = truck.halfW + car.halfW + 0.6 * M;
    for (const [lx, ly] of [[-back, 0], [0, side], [0, -side]] as const) {
      const p = truck.localToWorld(lx, ly);
      if (this.g.world.isInsideBuilding(p.x, p.y)) continue;
      car.place(p.x, p.y, car.angle);
      return;
    }
  }

  /** The trailer a tractor pulls, if it is still there. */
  trailerOf(tractor: Vehicle): Vehicle | null {
    if (!tractor.trailerId) return null;
    for (const v of this.g.vehicles) if (v.id === tractor.trailerId && v.alive) return v;
    return null;
  }

  /** What pulls a trailer (as `follow` last knew it), if it is still there. */
  tractorOf(t: Vehicle): Vehicle | null {
    const v = this.byId.get(t.towedById);
    return v?.alive ? v : null;
  }

  /** Two vehicles coupled together (they never collide with each other). */
  static coupled(a: Vehicle, b: Vehicle): boolean {
    return (a.trailerId !== 0 && a.trailerId === b.id) || (b.trailerId !== 0 && b.trailerId === a.id);
  }

  /** One trailer behind its tractor, as `follow` moves it (a browser ahead of the server: `PhysicsSystem.predictGroup`). */
  pull(tractor: Vehicle, t: Vehicle, dt: number): void {
    if (t.def.towed) this.swing(tractor, t, dt);
    else this.lift(tractor, t, dt);
  }

  private swing(tractor: Vehicle, t: Vehicle, dt: number): void {
    const at = (tractor.def.tows?.at ?? 0) * M;
    const hx = tractor.x - Math.cos(tractor.angle) * at,
      hy = tractor.y - Math.sin(tractor.angle) * at;
    // the kingpin is this far ahead of the trailer's centre, its axles this far behind
    const pin = t.halfL - (t.def.towed?.kingpin ?? 0) * M;
    const axles = t.def.style.axles;
    const axle = (axles ? -axles.reduce((s, a) => s + a, 0) / axles.length : t.def.length * 0.3) * M;
    const c = Math.cos(t.angle),
      s = Math.sin(t.angle);
    const kx = t.x + c * pin,
      ky = t.y + s * pin;
    let angle: number;
    const recouple = Math.hypot(kx - hx, ky - hy) > RECOUPLE * M;
    if (recouple) angle = tractor.angle;
    else {
      // the axles stay where they were; the trailer turns to point from them at the hitch
      const ax = t.x - c * axle,
        ay = t.y - s * axle;
      angle = Math.atan2(hy - ay, hx - ax);
      // reversing folds it round, but only so far
      const bend = Math.atan2(Math.sin(angle - tractor.angle), Math.cos(angle - tractor.angle));
      if (Math.abs(bend) > MAX_BEND) angle = tractor.angle + Math.sign(bend) * MAX_BEND;
    }
    const x = hx - Math.cos(angle) * pin,
      y = hy - Math.sin(angle) * pin;
    let da = angle - t.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (recouple) {
      // put back in line, not flung there: it moves as the tractor does
      t.vx = tractor.vx;
      t.vy = tractor.vy;
      t.omega = 0;
    } else {
      t.vx = (x - t.x) / dt;
      t.vy = (y - t.y) / dt;
      t.omega = da / dt;
    }
    t.spin = 0;
    t.speed = tractor.speed;
    t.braking = tractor.braking;
    t.hauled = tractor.driver !== 'none';
    t.persistent = tractor.persistent;
    t.x = x;
    t.y = y;
    t.angle = t.angle + da;
    // put back behind its tractor it is on the tractor's level; hauled, it comes onto a deck
    // and off it where it crosses the deck's end itself, a lorry's length after its tractor
    const decks = this.g.world.decks;
    if (recouple) {
      t.level = tractor.level;
      t.lx = x;
      t.ly = y;
    } else {
      const near = decks.count ? decks.near(x, y) : undefined;
      if (near || t.level) decks.keep(t, near, DECKS.kerb * M);
      else {
        t.lx = x;
        t.ly = y;
      }
    }
  }
}
