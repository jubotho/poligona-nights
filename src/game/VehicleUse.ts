import { TEXT } from '../data/text';
import { M, clamp, clamp01, dist, lerp } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';

/**
 * The player and cars: getting in and out, damage, fire and wrecks, tyre marks,
 * and the player's own car (`WORLD_CONFIG.starterVehicle`).
 */
/** How far a car blowing up reaches, and how hard it hits the cars around it. */
const BLAST_RADIUS = 6.4 * M;
const BLAST_DAMAGE = 150;

export class VehicleUse {
  /** The player's own car. */
  homeCar: Vehicle | null = null;
  /** The car the player last got into. */
  lastCar: Vehicle | null = null;
  private lastDriveX = 0;
  private lastDriveY = 0;

  constructor(private readonly g: Game) {}

  /** Closest usable car, measured to its body rather than its centre. */
  nearest(maxDist: number): Vehicle | null {
    const p = this.g.player;
    let best: Vehicle | null = null,
      bestD = maxDist;
    for (const v of this.g.vehicleGrid.queryRadius(p.x, p.y, maxDist + 6 * M)) {
      if (!v.alive || v.wreck || v.onFire || v.towedById) continue; // a trailer has no seat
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

  enter(v: Vehicle): void {
    const g = this.g;
    const p = g.player;
    if (p.vehicle || p.dead || v.wreck || v.onFire) return;
    const hijacked = v.driver === 'ai';
    const police = v.brain?.faction === 'police';
    if (hijacked) {
      const npc = g.traffic.ejectDriver(v);
      if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, g.rng.range(8, 12));
    }
    const stolen = !v.playerOwned;
    v.brain = null;
    v.sirenOn = false;
    v.driver = 'player';
    v.parked = false;
    v.playerOwned = true;
    v.lastUsed = g.time;
    v.input.throttle = v.input.brake = v.input.steer = 0;
    v.input.handbrake = false;
    p.vehicle = v;
    this.lastCar = v;
    p.vx = p.vy = 0;
    p.place(v.x, v.y, v.angle);
    this.lastDriveX = v.x;
    this.lastDriveY = v.y;
    g.audio.door(v.x, v.y);
    if (stolen) {
      g.stats.vehiclesStolen++;
      g.bus.emit('VEHICLE_STOLEN', { vehicle: v, hijacked });
      g.reportCrime(police ? 'police_car_theft' : hijacked ? 'carjack' : 'vehicle_theft', v.x, v.y);
    }
    g.bus.emit('VEHICLE_ENTERED', { vehicle: v, stolen });
  }

  /** Step out on the driver's side (or wherever there is room). */
  leave(force = false): boolean {
    const g = this.g;
    const p = g.player;
    const v = p.vehicle;
    if (!v) return false;
    if (!force && Math.abs(v.speed) > 9 * M) {
      g.messages.notify(TEXT.notice.tooFast, '#ffc233');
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
    v.lastUsed = g.time;
    v.input.throttle = v.input.steer = v.input.brake = 0;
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
    g.bus.emit('VEHICLE_EXITED', { vehicle: v });
    return true;
  }

  damage(v: Vehicle, amount: number, byPlayer: boolean, cause: string): void {
    if (v.wreck || !v.alive) return;
    // no single crash writes off the car you are driving
    if (v.driver === 'player' && cause === 'crash') amount = Math.min(amount, v.def.health * 0.28);
    const caught = v.damage(amount, byPlayer);
    if (caught && v.driver === 'player') this.g.messages.notify(TEXT.notice.fire(this.g.input.touch), '#ff4d5e');
  }

  explode(v: Vehicle): void {
    const g = this.g;
    if (v.wreck) return;
    const byPlayer = v.lastHitByPlayer;
    if (v.driver === 'player') {
      this.leave(true);
      g.player.invuln = 0;
      g.life.damage(400, 'explosion');
    }
    v.wreck = true;
    v.onFire = false;
    v.health = 0;
    v.brain = null;
    v.driver = 'none';
    v.sirenOn = false;
    v.chainTimer = -1;
    v.wreckTime = 0;
    this.blast(v.x, v.y, BLAST_RADIUS, byPlayer);
    g.bus.emit('VEHICLE_DESTROYED', { vehicle: v, byPlayer });
    if (byPlayer) g.reportCrime('vehicle_destroyed', v.x, v.y);
  }

  /**
   * A car going up: fire, smoke and a bang, a shove (and damage) to the cars around,
   * which may go up in turn. People only get a fright: they run (PedestrianSystem
   * hears the EXPLOSION), and you on foot are pushed back, unhurt.
   */
  private blast(x: number, y: number, radius: number, byPlayer: boolean): void {
    const g = this.g;
    g.fx.explosionFx(x, y, radius);
    g.audio.explosion(x, y, clamp(radius / (7 * M), 0.6, 1.3));
    const pt = g.playerTarget();
    g.camera.addTrauma(clamp01(1.25 - dist(x, y, pt.x, pt.y) / (radius * 4)) * 0.9);
    for (const v of g.vehicleGrid.queryRadius(x, y, radius + 6 * M)) {
      if (!v.alive || v.wreck) continue;
      const d = Math.max(0, dist(x, y, v.x, v.y) - v.halfW);
      if (d > radius) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(v.y - y, v.x - x);
      const k = (11 * M * f * 1300) / v.mass;
      v.vx += Math.cos(a) * k;
      v.vy += Math.sin(a) * k;
      v.spin += g.rng.range(-3, 3) * f;
      this.damage(v, BLAST_DAMAGE * f * 0.9, byPlayer, 'explosion');
      // a destroyed car goes up moments later: chain explosions
      if (v.health <= 0 && v.chainTimer < 0) v.chainTimer = g.rng.range(0.2, 0.55);
    }
    const p = g.player;
    const d = dist(x, y, p.x, p.y);
    if (!p.dead && !p.vehicle && d < radius) {
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(p.y - y, p.x - x);
      p.knockX += Math.cos(a) * 14 * M * f;
      p.knockY += Math.sin(a) * 14 * M * f;
    }
    g.bus.emit('EXPLOSION', { x, y, radius, byPlayer });
  }

  /** The car a repair is for: the one being driven, else the last one driven, else the player's own. */
  ownCar(): Vehicle | null {
    const ok = (v: Vehicle | null): v is Vehicle => !!v && v.alive && !v.wreck;
    const p = this.g.player;
    if (ok(p.vehicle)) return p.vehicle;
    if (ok(this.lastCar)) return this.lastCar;
    return ok(this.homeCar) ? this.homeCar : null;
  }

  // ------------------------------------------------------------- the home car
  /** Put the player's own car on its parking place, moving ambient cars out of the way. */
  parkHomeCar(): void {
    const g = this.g;
    const cfg = WORLD_CONFIG.starterVehicle;
    const at = g.world.resolveAnchor(cfg.at);
    g.clearSpot(at.x, at.y);
    const v = g.spawnVehicle(cfg.vehicle, at.x, at.y, at.angle);
    v.parked = true;
    v.persistent = true;
    v.playerOwned = true;
    this.homeCar = v;
  }

  // -------------------------------------------------------------------- step
  /** After physics: odometer, the home car, smoke, fire and tyre marks. */
  update(dt: number): void {
    const g = this.g;
    const p = g.player;
    if (p.vehicle) {
      g.stats.distanceDriven += dist(this.lastDriveX, this.lastDriveY, p.x, p.y) / M;
      this.lastDriveX = p.x;
      this.lastDriveY = p.y;
      p.vehicle.lastUsed = g.time;
    }
    // a wrecked home car is replaced once its wreck is gone and nobody is looking at the kerb
    if (this.homeCar && !this.homeCar.alive) {
      const at = g.world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
      if (!g.camera.isVisible(at.x, at.y, 8 * M)) this.parkHomeCar();
    }
    for (const v of g.vehicles) if (v.alive) this.effects(v, dt);
  }

  private effects(v: Vehicle, dt: number): void {
    const fx = this.g.fx;
    if (v.wreck) {
      v.wreckTime += dt;
      v.smokeTimer -= dt;
      if (v.wreckTime < 22 && v.smokeTimer <= 0) {
        v.smokeTimer = 0.16;
        fx.smoke(v.x + fx.rng.range(-8, 8), v.y + fx.rng.range(-8, 8), 1.6, 0.9, true);
        if (v.wreckTime < 7) fx.fire(v.x + fx.rng.range(-12, 12), v.y + fx.rng.range(-8, 8), 1.2, true);
      }
      return;
    }
    if (v.chainTimer >= 0) {
      v.chainTimer -= dt;
      if (v.chainTimer < 0) {
        this.explode(v);
        return;
      }
    }
    const hood = v.localToWorld(v.halfL * 0.6, 0);
    if (v.onFire) {
      v.fireTimer -= dt;
      fx.fire(hood.x, hood.y, 1.3, true);
      if (fx.rng.next() < 0.5) fx.smoke(hood.x, hood.y, 1.5, 0.95, true);
      if (fx.rng.next() < 0.2) fx.light(hood.x, hood.y, 9 * M, '255,150,60', 0.12);
      if (v.fireTimer <= 0) this.explode(v);
    } else if (v.healthFrac < 0.5) {
      v.smokeTimer -= dt;
      if (v.smokeTimer <= 0) {
        v.smokeTimer = lerp(0.05, 0.3, v.healthFrac * 2);
        fx.smoke(hood.x, hood.y, 0.9, v.healthFrac < 0.25 ? 0.85 : 0.35, false, v.vx * 0.3, v.vy * 0.3);
      }
    }
    // tyre marks from the rear wheels
    const sliding = v.skid > 0.12 && Math.hypot(v.vx, v.vy) > 2 * M;
    for (let i = 0; i < 2; i++) {
      if (!sliding) {
        v.skidPrev[i] = null;
        continue;
      }
      const w = v.localToWorld(-v.halfL * 0.62, (i === 0 ? -1 : 1) * v.halfW * 0.8);
      const prev = v.skidPrev[i];
      if (prev && dist(prev.x, prev.y, w.x, w.y) < 3 * M) {
        if (v.surface >= 1) fx.skid(prev.x, prev.y, w.x, w.y, 3.2, clamp01(v.skid) * 0.6);
        else if (fx.rng.next() < 0.5) fx.dust(w.x, w.y, v.vx, v.vy);
      }
      v.skidPrev[i] = w;
      if (v.skid > 0.55 && v.surface >= 1 && fx.rng.next() < 0.3) fx.smoke(w.x, w.y, 0.7, 0.1, false, v.vx * 0.2, v.vy * 0.2);
    }
  }
}
