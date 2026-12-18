import { TEXT } from '../data/text';
import { M, dist } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Vehicle } from '../entities/Vehicle';
import { airborne } from '../entities/flight';
import type { Slot } from './Slot';

/**
 * One player and cars: getting in and out, the odometer, and the player's own car
 * (`WORLD_CONFIG.starterVehicle`). What happens to the cars themselves (damage, fire,
 * wrecks) is the world's: systems/CarDamage.ts.
 */
export class VehicleUse {
  /** The player's own car. */
  homeCar: Vehicle | null = null;
  /** Which of `starterVehicle.vehicles` this player's car is. */
  private homeId = '';
  /** The car the player last got into. */
  lastCar: Vehicle | null = null;
  private lastDriveX = 0;
  private lastDriveY = 0;

  constructor(private readonly s: Slot) {}

  /** Closest usable car, measured to its body rather than its centre. */
  nearest(maxDist: number): Vehicle | null {
    const p = this.s.player;
    let best: Vehicle | null = null,
      bestD = maxDist;
    for (const v of this.s.g.vehicleGrid.queryRadius(p.x, p.y, maxDist + 6 * M)) {
      if (!v.alive || v.wreck || v.onFire || v.towedById || airborne(v)) continue; // a trailer has no seat, a plane up there no door
      // another player at the wheel: in beside them, if a seat is free and the car stands;
      // another player's own or quest car with nobody at the wheel: not yours to take
      if (v.driver === 'player' ? !this.canRide(v) : v.owner && v.owner !== this.s.id && v.persistent) continue;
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
    this.lastCar = v;
    p.vx = p.vy = 0;
    p.place(v.x, v.y, v.angle);
    this.lastDriveX = v.x;
    this.lastDriveY = v.y;
    g.audio.door(v.x, v.y);
    if (v.def.plane) s.messages.notify(TEXT.notice.planeKeys(s.input.touch), '#28e0ff');
    if (v.def.hose) s.messages.notify(TEXT.notice.hoseKeys(s.input.touch), '#28e0ff');
    if (stolen) {
      s.stats.vehiclesStolen++;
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
    if (!force && airborne(v)) {
      s.messages.notify(TEXT.notice.inAir, '#ffc233');
      return false;
    }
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
    p.vx = v.vx * 0.4;
    p.vy = v.vy * 0.4;
    v.driver = 'none';
    v.driverSlot = 0;
    v.sirenOn = false;
    if (v.hose) v.hose.on = false;
    v.lastUsed = g.time;
    v.input.throttle = v.input.steer = v.input.brake = v.input.pitch = 0;
    v.input.handbrake = false;
    // passengers climb out too
    v.passengers.forEach((n, i) => {
      if (!n.alive) return;
      const q = v.localToWorld(-0.3 * v.halfL - i * 10, side);
      const safe = g.world.pushOutOfBuildings(q.x, q.y, n.radius + 2);
      n.vehicle = null;
      n.place(safe.x, safe.y, v.angle);
    });
    v.passengers = [];
    g.audio.door(v.x, v.y);
    s.bus.emit('VEHICLE_EXITED', { vehicle: v });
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
  private freeSpotNear(at: { x: number; y: number; angle: number }): { x: number; y: number; angle: number } {
    const g = this.s.g;
    const taken = (x: number, y: number): boolean => g.vehicles.some((o) => o.alive && o.persistent && dist(o.x, o.y, x, y) < 6 * M);
    if (!taken(at.x, at.y)) return at;
    let best: { x: number; y: number; angle: number } | null = null,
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

  parkHomeCar(): void {
    const g = this.s.g;
    const cfg = WORLD_CONFIG.starterVehicle;
    // one of the top cars, picked once: after a wreck the same one is waiting
    this.homeId ||= g.rng.pick(cfg.vehicles);
    const at = this.freeSpotNear(g.world.resolveAnchor(cfg.at));
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(this.homeId, at.x, at.y, at.angle, { owner: this.s.id });
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    this.homeCar = v;
  }

  // -------------------------------------------------------------------- step
  /** After physics: the odometer and the home car. */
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
    if (v) {
      s.stats.distanceDriven += dist(this.lastDriveX, this.lastDriveY, p.x, p.y) / M;
      this.lastDriveX = p.x;
      this.lastDriveY = p.y;
      v.lastUsed = g.time;
    }
    // a wrecked home car is replaced once its wreck is gone and nobody is looking at the kerb
    if (this.homeCar && !this.homeCar.alive) {
      const at = g.world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
      if (!g.anyoneSees(at.x, at.y, 8 * M)) this.parkHomeCar();
    }
  }
}
