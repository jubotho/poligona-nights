import { openTo } from '../entities/ownership';
import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import { PARACHUTE } from '../data/onFoot';
import type { Vehicle } from '../entities/Vehicle';
import { airborne } from '../entities/flight';
import { freeSpotNear } from './Garage';
import type { Spot } from '../world/RoomPlacement';
import type { Slot } from './Slot';

/**
 * One player and cars: getting in and out, and the player's own car
 * (`WORLD_CONFIG.starterVehicle`). What happens to the cars themselves (damage, fire,
 * wrecks) is the world's: systems/CarDamage.ts.
 */
export class VehicleUse {
  /** The player's own car. */
  homeCar: Vehicle | null = null;
  /** Which of `starterVehicle.vehicles` this player's car is. */
  private homeId = '';
  /** Their second car (`starterVehicle.beside`), parked beside them as they come in. */
  besideCar: Vehicle | null = null;
  /** The car the player last got into. */
  lastCar: Vehicle | null = null;

  constructor(private readonly s: Slot) {}

  /** Closest usable car, measured to its body rather than its centre. */
  nearest(maxDist: number): Vehicle | null {
    const p = this.s.player;
    let best: Vehicle | null = null,
      bestD = maxDist;
    for (const v of this.s.g.vehicleGrid.queryRadius(p.x, p.y, maxDist + 6 * M)) {
      if (!v.alive || v.wreck || v.onFire || v.towedById || v.level !== p.level || airborne(v)) continue; // a trailer has no seat, a plane up there no door, a car on a bridge overhead none either
      // another player at the wheel: in beside them, if a seat is free and the car stands;
      // another player's own or quest car with nobody at the wheel: not yours to take
      if (v.driver === 'player' ? !this.canRide(v) : !openTo(v, this.s) && v.persistent) continue;
      const c = Math.cos(v.angle),
        s = Math.sin(v.angle);
      const lx = (p.x - v.x) * c + (p.y - v.y) * s,
        ly = -(p.x - v.x) * s + (p.y - v.y) * c;
      const d = Math.hypot(Math.max(0, Math.abs(lx) - v.halfL), Math.max(0, Math.abs(ly) - v.halfW));
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  /** Another player drives `v`: a seat is free beside them and the car (almost) stands. */
  canRide(v: Vehicle): boolean {
    const g = this.s.g;
    if (v.driver !== 'player' || v.driverSlot === this.s.id || !g.slot(v.driverSlot)) return false;
    const seats = v.def.seats ?? WORLD_CONFIG.ride.seats;
    return Math.abs(v.speed) < WORLD_CONFIG.ride.stopped * M && g.inCar(v).length < seats;
  }

  /** In beside another player, who drives: this one only rides. */
  ride(v: Vehicle): void {
    const s = this.s;
    const p = s.player;
    if (p.vehicle || p.dead || !this.canRide(v)) return;
    p.vehicle = v;
    p.vx = p.vy = 0;
    p.place(v.x, v.y, v.angle);
    p.level = v.level;
    s.g.audio.door(v.x, v.y);
  }

  enter(v: Vehicle): void {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    if (p.fling) return;
    if (v.driver === 'player') {
      this.ride(v);
      return;
    }
    if (p.vehicle || p.dead || v.wreck || v.onFire) return;
    const hijacked = v.driver === 'ai';
    const police = v.brain?.faction === 'police';
    if (hijacked) {
      const npc = g.traffic.ejectDriver(v);
      if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, g.rng.range(8, 12));
    }
    // an airfield's planes are there to be flown: taking one is no theft
    const stolen = !v.playerOwned && !v.def.plane;
    g.tow.collect(v, s);
    v.brain = null;
    v.sirenOn = false;
    v.driver = 'player';
    v.driverSlot = s.id;
    v.parked = false;
    // a bike that went down is stood up again
    v.fallen = false;
    v.playerOwned = true;
    v.lastUsed = g.time;
    v.input.throttle = v.input.brake = v.input.steer = v.input.pitch = 0;
    v.input.handbrake = false;
    p.vehicle = v;
    s.radio.enter(v);
    this.lastCar = v;
    p.vx = p.vy = 0;
    p.place(v.x, v.y, v.angle);
    p.level = v.level;
    g.audio.door(v.x, v.y);
    if (v.def.plane) s.messages.notify(TEXT.notice.planeKeys(s.input.touch), '#28e0ff');
    if (v.def.hose) s.messages.notify(TEXT.notice.hoseKeys(s.input.touch), '#28e0ff');
    if (stolen) {
      s.bus.emit('VEHICLE_STOLEN', { vehicle: v, hijacked });
      s.reportCrime(police ? 'police_car_theft' : hijacked ? 'carjack' : 'vehicle_theft', v.x, v.y);
    }
    s.bus.emit('VEHICLE_ENTERED', { vehicle: v, stolen });
  }

  /** Step out on the driver's side (or wherever there is room); one riding along, on the other side, once the car stands. */
  leave(force = false): boolean {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    const v = p.vehicle;
    if (!v) return false;
    if (!force && airborne(v)) return this.bailOut(v);
    if (v.driverSlot !== s.id) return this.getOff(v, force);
    if (!force && Math.abs(v.speed) > 9 * M) {
      s.messages.notify(TEXT.notice.tooFast, '#ffc233');
      return false;
    }
    const side = v.halfW + p.radius + 0.25 * M;
    const options: [number, number][] = [[0, -side], [0, side], [-v.halfL - p.radius - 4, 0], [v.halfL + p.radius + 4, 0]];
    let pos = v.localToWorld(0, -side);
    for (const [lx, ly] of options) {
      const c = v.localToWorld(lx, ly);
      if (!g.world.isInsideBuilding(c.x, c.y)) {
        pos = c;
        break;
      }
    }
    p.vehicle = null;
    p.place(pos.x, pos.y, v.angle);
    p.level = g.world.decks.beside(v.level, pos.x, pos.y);
    p.vx = v.vx * 0.4;
    p.vy = v.vy * 0.4;
    this.letGo(v);
    // passengers climb out too
    v.passengers.forEach((n, i) => {
      if (!n.alive) return;
      const q = v.localToWorld(-0.3 * v.halfL - i * 10, side);
      const safe = g.world.pushOutOfBuildings(q.x, q.y, n.radius + 2);
      n.vehicle = null;
      n.place(safe.x, safe.y, v.angle);
      n.level = g.world.decks.beside(v.level, safe.x, safe.y);
    });
    v.passengers = [];
    g.audio.door(v.x, v.y);
    s.bus.emit('VEHICLE_EXITED', { vehicle: v });
    return true;
  }

  /** The driver's hands off the controls: the car is nobody's to drive. */
  private letGo(v: Vehicle): void {
    v.driver = 'none';
    v.driverSlot = 0;
    v.sirenOn = false;
    if (v.hose) v.hose.on = false;
    v.lastUsed = this.s.g.time;
    v.input.throttle = v.input.steer = v.input.brake = v.input.pitch = 0;
    v.input.handbrake = false;
  }

  /**
   * Out of a plane in the air, under a parachute (`PARACHUTE`): the hero falls from where the
   * plane is, with part of its speed, and lands unhurt. The pilot's plane is nobody's then and
   * comes down by itself; one riding along only jumps.
   */
  private bailOut(v: Vehicle): boolean {
    const s = this.s;
    const p = s.player;
    const f = v.flight!;
    if (f.z < PARACHUTE.jump * M) {
      s.messages.notify(TEXT.notice.inAir, '#ffc233');
      return false;
    }
    const pilot = v.driverSlot === s.id;
    p.vehicle = null;
    p.place(v.x, v.y, v.angle);
    p.level = 0;
    p.z = p.pz = f.z;
    p.vz = Math.min(0, f.vz);
    p.vx = v.vx * PARACHUTE.keep;
    p.vy = v.vy * PARACHUTE.keep;
    s.g.audio.door(v.x, v.y);
    s.messages.notify(TEXT.notice.parachute(s.input.touch), '#28e0ff');
    if (pilot) {
      this.letGo(v);
      s.bus.emit('VEHICLE_EXITED', { vehicle: v });
    }
    return true;
  }

  /** Out of a car someone else drives (or nobody does now), on the passenger's side. */
  private getOff(v: Vehicle, force: boolean): boolean {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    // out of a car that burns as soon as a driver may, else once it (almost) stands
    const most = v.onFire ? 9 : WORLD_CONFIG.ride.stopped;
    if (!force && Math.abs(v.speed) >= most * M) {
      s.messages.notify(TEXT.notice.rideStop, '#ffc233');
      return false;
    }
    const side = v.halfW + p.radius + 0.25 * M;
    const options: [number, number][] = [[0, side], [0, -side], [-v.halfL - p.radius - 4, 0], [v.halfL + p.radius + 4, 0]];
    let pos = v.localToWorld(0, side);
    for (const [lx, ly] of options) {
      const c = v.localToWorld(lx, ly);
      if (!g.world.isInsideBuilding(c.x, c.y)) {
        pos = c;
        break;
      }
    }
    p.vehicle = null;
    p.place(pos.x, pos.y, v.angle);
    p.level = g.world.decks.beside(v.level, pos.x, pos.y);
    p.vx = v.vx * 0.4;
    p.vy = v.vy * 0.4;
    g.audio.door(v.x, v.y);
    return true;
  }

  /** The car a repair is for: the one being driven, else the last one driven, else the player's own. */
  ownCar(): Vehicle | null {
    const ok = (v: Vehicle | null): v is Vehicle => !!v && v.alive && !v.wreck;
    const p = this.s.player;
    if (ok(p.vehicle)) return p.vehicle;
    if (ok(this.lastCar)) return this.lastCar;
    return ok(this.homeCar) ? this.homeCar : null;
  }

  // ------------------------------------------------------------- the home car
  /** Put the player's own car on its parking place, moving ambient cars out of the way. */
  /**
   * The home car's place, or (another player's own car stands there: the shared world)
   * the nearest free parking place to it.
   */
  /** Their own car parked at the start, or at `near` (in `color`, else one of its own). */
  parkHomeCar(near?: Spot, color?: string): void {
    const g = this.s.g;
    const cfg = WORLD_CONFIG.starterVehicle;
    // one of the top cars, picked once: after a wreck the same one is waiting
    this.homeId ||= g.rng.pick(cfg.vehicles);
    const at = freeSpotNear(g, near ?? g.world.resolveAnchor(cfg.at));
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(this.homeId, at.x, at.y, at.angle, { owner: this.s.id, ...(color ? { color } : {}) });
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    this.homeCar = v;
  }

  /**
   * Their own car of `model` (one of `starterVehicle.vehicles`) and `color` brought to `at`,
   * where a save says they left it, in place of the one at the start: null for another model.
   */
  moveHomeCar(model: string, color: string, at: Spot): Vehicle | null {
    if (model === WORLD_CONFIG.starterVehicle.beside) {
      const v = this.parkBesideCar(color);
      if (v) {
        v.place(at.x, at.y, at.angle);
        v.level = this.s.g.world.decks.beside(this.s.player.level, at.x, at.y);
      }
      return v;
    }
    if (!WORLD_CONFIG.starterVehicle.vehicles.includes(model)) return null;
    const old = this.homeCar;
    if (old) {
      if (this.s.player.vehicle === old) this.leave(true);
      old.alive = false;
    }
    this.homeId = model;
    this.parkHomeCar(at, color);
    return this.homeCar;
  }

  /**
   * Their second car (`starterVehicle.beside`) brought beside where they are now, out of the
   * traffic (`besideSpot`); in `color` when given. Left where it is while they (or anyone) sit in it.
   */
  parkBesideCar(color?: string): Vehicle | null {
    const s = this.s;
    const g = s.g;
    const id = WORLD_CONFIG.starterVehicle.beside;
    if (!id) return null;
    let v = this.besideCar;
    if (v && (!v.alive || v.wreck)) v = this.besideCar = null;
    if (v && (v.driver === 'player' || g.inCar(v).length)) return v;
    const p = s.player;
    const by = p.vehicle ?? p;
    const at = besideSpot(s, { x: by.x, y: by.y, angle: by.angle }, v);
    // beside them up on a bridge's deck, it is on the deck where the deck reaches
    const level = g.world.decks.beside(by.level, at.x, at.y);
    if (v) {
      v.place(at.x, at.y, at.angle);
      v.level = level;
      v.vx = v.vy = v.speed = v.spin = v.omega = 0;
      if (color) v.color = color;
      return v;
    }
    g.clearSpot(at.x, at.y, level);
    v = g.spawnVehicle(id, at.x, at.y, at.angle, { owner: s.id, level, ...(color ? { color } : {}) });
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    return (this.besideCar = v);
  }

  // -------------------------------------------------------------------- step
  /** After physics: the car being driven is in use, and the home car. */
  update(): void {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    // the car one rode in is gone (taken off the street): they stand where it was
    if (p.vehicle && !p.vehicle.alive) {
      p.vehicle = null;
      p.vx = p.vy = 0;
    }
    const v = s.driving;
    if (v) v.lastUsed = g.time;
    // a wrecked home car is replaced once its wreck is gone and nobody is looking at the kerb
    if (this.homeCar && !this.homeCar.alive) {
      const at = g.world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
      if (!g.anyoneSees(at.x, at.y, 8 * M)) this.parkHomeCar();
    }
  }
}

/**
 * Room for a car beside `by` (a car or a person), out of the traffic: the nearest free
 * parking place within `BESIDE.near` metres, else pulled off the tarmac of the nearest
 * street (within `BESIDE.kerb`), else the nearest free parking place further off.
 */
function besideSpot(s: Slot, by: Spot, self: Vehicle | null): Spot {
  const g = s.g;
  const taken = (x: number, y: number): boolean =>
    dist(x, y, by.x, by.y) < 3 * M ||
    g.vehicles.some((o) => o !== self && o.alive && (o.persistent || o.driver === 'player') && dist(o.x, o.y, x, y) < 4.2 * M);
  const parking = (r: number): Spot | null => {
    let best: Spot | null = null,
      bestD = r * M;
    for (const p of g.traffic.spotsNear(by.x, by.y, bestD)) {
      const d = dist(p.x, p.y, by.x, by.y);
      if (d < bestD && !taken(p.x, p.y)) {
        bestD = d;
        best = p;
      }
    }
    return best;
  };
  const near = parking(BESIDE.near);
  if (near) return near;
  const kerb = g.world.parkNear(by.x, by.y);
  if (dist(kerb.x, kerb.y, by.x, by.y) < BESIDE.kerb * M && !taken(kerb.x, kerb.y)) return kerb;
  return parking(BESIDE.far) ?? freeSpotNear(g, by);
}

/** How far a parking place may be to count as beside (m), how far the kerb, how far a place at all. */
const BESIDE = { near: 45, kerb: 90, far: 160 };
