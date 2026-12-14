import { M, clamp01, dist, lerp, rnd } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';

/**
 * The player and cars: getting in and out, damage, fire and wrecks, tyre marks,
 * and the family car that waits by the kerb (`WORLD_CONFIG.starterVehicle`).
 */
export class VehicleUse {
  /** The player's own car. */
  homeCar: Vehicle | null = null;
  private lastDriveX = 0;
  private lastDriveY = 0;

  constructor(private readonly g: Game) {}

  /** Closest usable car, measured to its body rather than its centre. */
  nearest(maxDist: number): Vehicle | null {
    const p = this.g.player;
    let best: Vehicle | null = null,
      bestD = maxDist;
    for (const v of this.g.vehicleGrid.queryRadius(p.x, p.y, maxDist + 6 * M)) {
      if (!v.alive || v.wreck || v.onFire) continue;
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
      if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, rnd(8, 12));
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
    p.vx = p.vy = 0;
    p.reloadLeft = 0;
    p.place(v.x, v.y, v.angle);
    this.lastDriveX = v.x;
    this.lastDriveY = v.y;
    g.audio.door(v.x, v.y);
    if (stolen) {
      g.stats.vehiclesStolen++;
      g.bus.emit('VEHICLE_STOLEN', { vehicle: v, hijacked });
      g.reportCrime(police ? 'cop_assault' : hijacked ? 'carjack' : 'vehicle_theft', v.x, v.y);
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
      g.messages.notify('Too fast to bail out', '#ffc233');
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
      if (!n.alive || n.dead) return;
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
    if (caught && v.driver === 'player') this.g.messages.notify('ENGINE ON FIRE — BAIL OUT! [F]', '#ff4d5e');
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
    g.weapons.explode(v.x, v.y, 6.4 * M, 150, byPlayer);
    g.bus.emit('VEHICLE_DESTROYED', { vehicle: v, byPlayer });
    if (byPlayer) g.reportCrime('vehicle_destroyed', v.x, v.y);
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
        fx.smoke(v.x + rnd(-8, 8), v.y + rnd(-8, 8), 1.6, 0.9, true);
        if (v.wreckTime < 7) fx.fire(v.x + rnd(-12, 12), v.y + rnd(-8, 8), 1.2, true);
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
      if (Math.random() < 0.5) fx.smoke(hood.x, hood.y, 1.5, 0.95, true);
      if (Math.random() < 0.2) fx.light(hood.x, hood.y, 9 * M, '255,150,60', 0.12);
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
        else if (Math.random() < 0.5) fx.dust(w.x, w.y, v.vx, v.vy);
      }
      v.skidPrev[i] = w;
      if (v.skid > 0.55 && v.surface >= 1 && Math.random() < 0.3) fx.smoke(w.x, w.y, 0.7, 0.1, false, v.vx * 0.2, v.vy * 0.2);
    }
  }
}
