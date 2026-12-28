import { airborne } from '../entities/flight';
import { TEXT } from '../data/text';
import { DENTS } from '../data/dents';
import { FIRE } from '../data/fire';
import { M, clamp, clamp01, dist, lerp } from '../core/math';
import type { Vehicle, VehicleBrain } from '../entities/Vehicle';
import { hitDent } from './Dents';
import { blowParts, knockParts, shakeParts } from './CarParts';
import { knockBike } from './BikeCrash';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';

/** Drivers with somewhere to be, and how much of its health their vehicle keeps through the knocks of the traffic. */
const ON_BUSINESS: ReadonlySet<VehicleBrain['kind']> = new Set(['errand', 'brigade', 'tow', 'convoy'] as const);
const WORN = 0.35;

/** How far a car blowing up reaches, and how hard it hits the cars around it. */
const BLAST_RADIUS = 6.4 * M;
const BLAST_DAMAGE = 150;

/**
 * What happens to every car in the world: damage, fire and wrecks, blowing up and the
 * blast, smoke and tyre marks. A car a player drives tells that player (`g.driverOf`):
 * they climb out of a car that goes up, and hear that it burns.
 */
export class CarDamage {
  constructor(private readonly g: Game) {}

  /** `by`: the player whose car did it (null: a wall, a blast nobody set off). */
  damage(v: Vehicle, amount: number, by: Slot | null, cause: string): void {
    if (v.wreck || !v.alive) return;
    const driver = this.g.driverOf(v);
    // a bumper car's rubber takes most of a crash
    if (cause === 'crash' && v.def.bumper) amount *= v.def.bumper.harm;
    // no single crash writes off the car you are driving
    if (driver && cause === 'crash') amount = Math.min(amount, v.def.health * 0.28);
    // one the game drives on some business (an ambulance, a car of a quest) is worn by the knocks of the
    // traffic on its way, never finished off by them: only a player can do that
    if (cause === 'crash' && !by && v.brain && ON_BUSINESS.has(v.brain.kind)) amount = Math.min(amount, Math.max(0, v.health - v.def.health * WORN));
    const caught = v.damage(amount, by !== null);
    if (by) v.lastHitBy = by.id;
    // everyone in it hears that it burns: the driver and those riding along
    if (caught) for (const s of this.g.inCar(v)) s.messages.notify(airborne(v) ? TEXT.notice.fireAloft : TEXT.notice.fire(s.input.touch), '#ff4d5e');
  }

  /**
   * What a knock leaves on the car (looks only): a dent (`systems/Dents.ts`) and parts
   * knocked loose or off (`systems/CarParts.ts`), at world point (x, y), the metal pushed
   * along (nx, ny), as hard as an impact of `speed` m/s.
   */
  dent(v: Vehicle, x: number, y: number, nx: number, ny: number, speed: number): void {
    // a motorbike has no metal to dent: it goes down, and throws its rider (systems/BikeCrash.ts)
    if (v.def.bike) return knockBike(this.g, v, speed);
    // a plane's body is not shaped like a car's: it shows no dents (yet)
    if (v.def.plane) return;
    // rubber springs back
    if (v.def.bumper) return;
    hitDent(v, x, y, nx, ny, speed);
    knockParts(v, x, y, nx, ny, speed);
  }

  explode(v: Vehicle): void {
    const g = this.g;
    if (v.wreck) return;
    const byPlayer = v.lastHitByPlayer;
    const by = byPlayer ? g.slot(v.lastHitBy) : null;
    // everyone still in it, the driver and those riding along, ends up in hospital
    for (const s of g.inCar(v)) {
      s.vehicleUse.leave(true);
      s.player.invuln = 0;
      s.life.damage(400, 'explosion');
    }
    blowParts(v);
    v.wreck = true;
    v.onFire = false;
    // the shell burns on until the water puts it out, or it burns out (`FIRE`)
    v.fire = 1;
    v.health = 0;
    v.brain = null;
    v.driver = 'none';
    v.driverSlot = 0;
    v.sirenOn = false;
    v.chainTimer = -1;
    v.wreckTime = 0;
    this.blast(v.x, v.y, BLAST_RADIUS, by, byPlayer, v.level);
    g.broadcast('VEHICLE_DESTROYED', { vehicle: v, byPlayer, by: by?.id ?? 0 });
    if (by) by.reportCrime('vehicle_destroyed', v.x, v.y);
  }

  /**
   * A car going up: fire, smoke and a bang, a shove (and damage) to the cars around,
   * which may go up in turn. People only get a fright: they run (PedestrianSystem
   * hears the EXPLOSION), and players on foot are pushed back, unhurt.
   */
  private blast(x: number, y: number, radius: number, by: Slot | null, byPlayer: boolean, level: number): void {
    const g = this.g;
    g.fx.on(level).explosionFx(x, y, radius);
    g.audio.explosion(x, y, clamp(radius / (7 * M), 0.6, 1.3));
    for (const s of g.slots) {
      const pt = s.playerTarget();
      s.camera.addTrauma(clamp01(1.25 - dist(x, y, pt.x, pt.y) / (radius * 4)) * 0.9);
    }
    for (const v of g.vehicleGrid.queryRadius(x, y, radius + 6 * M)) {
      // what is under a bridge, or on it over the blast, is out of it
      if (!v.alive || v.wreck || v.level !== level) continue;
      const d = Math.max(0, dist(x, y, v.x, v.y) - v.halfW);
      if (d > radius) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(v.y - y, v.x - x);
      const k = (11 * M * f * 1300) / v.mass;
      v.vx += Math.cos(a) * k;
      v.vy += Math.sin(a) * k;
      v.spin += g.rng.range(-3, 3) * f;
      // dented on the side that faces the blast, pushed away from it
      const c = Math.cos(v.angle),
        s = Math.sin(v.angle);
      const lx = clamp((x - v.x) * c + (y - v.y) * s, -v.halfL, v.halfL),
        ly = clamp(-(x - v.x) * s + (y - v.y) * c, -v.halfW, v.halfW);
      const px = v.x + lx * c - ly * s,
        py = v.y + lx * s + ly * c;
      const pd = Math.hypot(px - x, py - y);
      if (pd > 1e-3) this.dent(v, px, py, (px - x) / pd, (py - y) / pd, DENTS.blast * f);
      this.damage(v, BLAST_DAMAGE * f * 0.9, by, 'explosion');
      // a destroyed car goes up moments later: chain explosions
      if (v.health <= 0 && v.chainTimer < 0) v.chainTimer = g.rng.range(0.2, 0.55);
    }
    for (const s of g.slots) {
      const p = s.player;
      const d = dist(x, y, p.x, p.y);
      if (p.dead || p.vehicle || d >= radius || p.level !== level) continue;
      const f = Math.pow(1 - d / radius, 0.7);
      const a = Math.atan2(p.y - y, p.x - x);
      p.knockX += Math.cos(a) * 14 * M * f;
      p.knockY += Math.sin(a) * 14 * M * f;
    }
    g.broadcast('EXPLOSION', { x, y, radius, byPlayer, level });
  }

  // -------------------------------------------------------------------- step
  /** After physics: smoke, fire, wrecks and tyre marks of every car. */
  update(dt: number): void {
    for (const v of this.g.vehicles) if (v.alive) this.effects(v, dt, true);
  }

  /** Only how the cars look (smoke, fire, tyre marks), never what happens: a browser in the shared world, whose server decides. */
  updateLooks(dt: number): void {
    for (const v of this.g.vehicles) if (v.alive) this.effects(v, dt, false);
  }

  /** `live`: this game decides (a fire burns out into a blast, a wreck sets the next off). */
  private effects(v: Vehicle, dt: number, live: boolean): void {
    const fx = this.g.fx.on(v.level);
    if (v.wreck) {
      v.wreckTime += dt;
      if (live && v.fire > 0) v.fire = Math.max(0, v.fire - dt / FIRE.wreckBurns);
      v.smokeTimer -= dt;
      // it burns while it burns (a browser is told only whether), then smokes a while
      if ((v.fire > 0 || v.wreckTime < 22) && v.smokeTimer <= 0) {
        v.smokeTimer = 0.16;
        fx.smoke(v.x + fx.rng.range(-8, 8), v.y + fx.rng.range(-8, 8), 1.6, v.fire > 0 ? 0.9 : 0.6, true);
        if (v.fire > 0) {
          fx.fire(v.x + fx.rng.range(-12, 12), v.y + fx.rng.range(-8, 8), 1.2, true);
          if (fx.rng.next() < 0.3) fx.light(v.x, v.y, 11 * M, '255,140,50', 0.2);
        }
      }
      return;
    }
    if (live && v.chainTimer >= 0) {
      v.chainTimer -= dt;
      if (v.chainTimer < 0) {
        this.explode(v);
        return;
      }
    }
    // a part hanging loose works itself off at speed, with a clatter
    if (live && v.parts && shakeParts(v, dt)) this.g.audio.crash(0.25, v.x, v.y);
    const hood = v.localToWorld(v.halfL * 0.6, 0);
    if (v.onFire) {
      // a plane burning in the air comes down first: it goes up only once on the ground
      if (!airborne(v)) v.fireTimer -= dt;
      fx.fire(hood.x, hood.y, 1.3, true);
      if (fx.rng.next() < 0.5) fx.smoke(hood.x, hood.y, 1.5, 0.95, true);
      if (fx.rng.next() < 0.2) fx.light(hood.x, hood.y, 9 * M, '255,150,60', 0.12);
      if (live && v.fireTimer <= 0) this.explode(v);
    } else if (v.healthFrac < 0.5) {
      v.smokeTimer -= dt;
      if (v.smokeTimer <= 0) {
        v.smokeTimer = lerp(0.05, 0.3, v.healthFrac * 2);
        fx.smoke(hood.x, hood.y, 0.9, v.healthFrac < 0.25 ? 0.85 : 0.35, false, v.vx * 0.3, v.vy * 0.3);
      }
    }
    // tyre marks from the rear wheels
    const sliding = v.skid > 0.12 && Math.hypot(v.vx, v.vy) > 2 * M;
    // a motorbike leaves one mark
    for (let i = v.def.bike ? 1 : 0; i < 2; i++) {
      if (!sliding) {
        v.skidPrev[i] = null;
        continue;
      }
      const w = v.localToWorld(-v.halfL * 0.62, v.def.bike ? 0 : (i === 0 ? -1 : 1) * v.halfW * 0.8);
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
