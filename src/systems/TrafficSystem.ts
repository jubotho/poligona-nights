import type { Game } from '../Game';
import { M, dist } from '../core/math';
import { NearPicker } from '../core/NearPicker';
import type { Npc } from '../entities/Npc';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { WORLD_CONFIG } from '../data/world';
import type { BusyRoad } from '../data/world';
import { VEHICLES } from '../data/vehicles';
import { laneOffset } from '../world/NavGraph';
import type { NavEdge, NavRoad } from '../world/NavGraph';
import type { RoadClass } from '../world/OsmParser';
import type { ParkingSpot } from '../world/WorldMap';
import { Hitches } from './Hitches';
import { TrafficDensity } from './TrafficDensity';
import { drivePursuit, driveTraffic } from './VehicleAI';

const SPAWN_MIN = 62 * M;
/** Moving cars out of sight are cleared away this far beyond `traffic.reach`. */
const DESPAWN_BEYOND = 25 * M;
/** The lanes round the player are measured again once the player has moved this far. */
const REMEASURE = 10 * M;
/** Cars per km of lane → cars per world px of lane. */
const PER_KM = 1 / (1000 * M);

/** A road that is never empty, its lanes near the player, and how many cars drive on them now. */
interface Busy {
  def: BusyRoad;
  density: TrafficDensity;
  count: number;
}

/**
 * Keeps civilian cars flowing along the real road graph around the player, as many
 * per km of lane as each road class gets (`WORLD_CONFIG.ambient.traffic`, scaled by
 * the hour of the day), fills parking spots with parked cars, and runs every AI
 * driver's brain. Busy roads (`ambient.busyRoads`) keep their own count.
 */
export class TrafficSystem {
  private readonly density: TrafficDensity;
  private readonly busy: Busy[];
  private readonly reach = WORLD_CONFIG.ambient.traffic.reach * M;
  private readonly despawn = this.reach + DESPAWN_BEYOND;
  private measured = { x: NaN, y: NaN, scale: -1 };
  private readonly busyByRoad = new Map<NavRoad, Busy | null>();
  private parking: NearPicker<ParkingSpot>;
  private spots = new Map<Vehicle, ParkingSpot>();
  /** The parking spots are where the aerial photos show real cars. */
  private readonly photoSpots: boolean;
  private nearSpots: ParkingSpot[] = [];
  private timer = 0;
  /** Response units with the siren on (civilians give way to them). */
  sirens: Vehicle[] = [];

  constructor(private readonly g: Game) {
    // spawn places are looked up around the player, so the size of the map does not matter
    this.parking = new NearPicker(g.world.parkingSpots, (p) => p, 50 * M);
    this.photoSpots = g.world.parkingSpots.some((p) => p.photo);
    this.busy = WORLD_CONFIG.ambient.busyRoads.map((def) => {
      const names = def.name.split('|');
      const edges = g.world.nav.edges.filter((e) => e.traffic && names.some((n) => e.road.name.includes(n)));
      return { def, density: new TrafficDensity(edges, () => def.perKm * PER_KM, 50 * M), count: 0 };
    });
    const perKm = WORLD_CONFIG.ambient.traffic.perKm;
    this.density = new TrafficDensity(
      g.world.nav.edges.filter((e) => e.traffic && !this.busyOf(e)),
      (e) => (perKm[e.road.cls as RoadClass] ?? 0) * PER_KM,
      50 * M,
    );
  }

  /** Measure the lanes round the player again when the player moved or the hour changed. */
  private measure(): void {
    const f = this.g.focus();
    const scale = this.g.clock.traffic;
    const m = this.measured;
    if (scale === m.scale && dist(f.x, f.y, m.x, m.y) < REMEASURE) return;
    m.x = f.x;
    m.y = f.y;
    m.scale = scale;
    this.density.around(f, this.reach, scale);
    for (const b of this.busy) b.density.around(f, b.def.reach * M, scale);
  }

  /** The busy road an edge belongs to, if any. */
  private busyOf(e: NavEdge | null | undefined): Busy | null {
    if (!e || this.busy.length === 0) return null;
    let b = this.busyByRoad.get(e.road);
    if (b === undefined) {
      b = this.busy.find((x) => x.def.name.split('|').some((n) => e.road.name.includes(n))) ?? null;
      this.busyByRoad.set(e.road, b);
    }
    return b;
  }

  /** Populate the streets around a point without caring about the camera (game start). */
  prefill(): void {
    // as many as the streets keep afterwards, so they do not thin out after the first minute
    this.measure();
    const fill = (density: TrafficDensity, busy?: Busy): void => {
      let left = Math.round(density.target);
      for (let i = 0; i < left * 3 && left > 0; i++) if (this.trySpawnTraffic(true, density, busy)) left--;
    };
    fill(this.density);
    for (const b of this.busy) fill(b.density, b);
    if (this.photoSpots) this.fillPhotoParking(0, true);
    else for (let i = 0; i < 60; i++) this.trySpawnParked(true);
  }

  update(dt: number): void {
    const g = this.g;
    this.sirens.length = 0;
    for (const v of g.vehicles) if (v.alive && v.sirenOn && v.driver === 'ai') this.sirens.push(v);
    for (const v of g.vehicles) {
      if (!v.alive || !v.brain || v.wreck) continue;
      if (v.onFire) {
        this.bail(v);
        continue;
      }
      if (v.brain.kind === 'pursuit') drivePursuit(v, g, dt);
      else if (v.driver === 'ai') driveTraffic(v, g, dt);
    }

    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.2;
    const f = g.focus();
    let moving = 0,
      parked = 0;
    for (const b of this.busy) b.count = 0;
    for (const v of g.vehicles) {
      if (!v.alive || v.towedById) continue; // a trailer comes and goes with its tractor (Hitches)
      const d = dist(v.x, v.y, f.x, f.y);
      const trailer = v.trailerId ? g.hitches.trailerOf(v) : null;
      const hidden = !g.camera.isVisible(v.x, v.y, v.radius + 2 * M) && !(trailer && g.camera.isVisible(trailer.x, trailer.y, trailer.radius + 2 * M));
      if (v.wreck) {
        if ((v.wreckTime > 40 && hidden) || v.wreckTime > 120) this.remove(v);
        continue;
      }
      if (v.persistent || v.driver === 'player') continue;
      const ambient = v.brain?.kind === 'traffic';
      if (ambient && v.brain!.faction === 'civ') {
        const gone = v.brain!.state === 'leaving';
        if ((d > this.despawn || (gone && d > 45 * M) || v.brain!.waiting > 22) && hidden) {
          this.remove(v);
          continue;
        }
        // a car on a busy road near the player counts for that road, not for the rest
        const busy = this.busyOf(v.brain!.edge);
        if (busy && d < busy.def.reach * M) busy.count++;
        else if (d < this.reach) moving++;
      } else if (ambient && hidden && d > 60 * M) {
        // police / crews that stood down drive off and vanish
        this.remove(v);
        continue;
      } else if (!v.brain) {
        // parked or abandoned
        const recentlyUsed = g.time - v.lastUsed < 90;
        // photo parking keeps cars only round the player, so the nearest spots always have theirs
        const far = this.photoSpots && v.parked ? (WORLD_CONFIG.ambient.photoParkedRadius + 30) * M : this.despawn + 30 * M;
        if (d > far && hidden && !recentlyUsed) {
          this.remove(v);
          continue;
        }
        if (v.parked) parked++;
      }
    }
    const cfg = WORLD_CONFIG.ambient;
    this.measure();
    if (moving < Math.round(this.density.target)) this.trySpawnTraffic(false, this.density);
    for (const b of this.busy) if (b.count < Math.round(b.density.target)) this.trySpawnTraffic(false, b.density, b);
    if (this.photoSpots) this.fillPhotoParking(parked, false);
    else if (parked < cfg.parked) this.trySpawnParked(false);
  }

  private remove(v: Vehicle): void {
    v.alive = false;
    const spot = this.spots.get(v);
    if (spot) {
      spot.used = false;
      this.spots.delete(v);
    }
  }

  private clearAt(x: number, y: number, r: number): boolean {
    for (const o of this.g.vehicleGrid.queryRadius(x, y, r + 6 * M)) if (o.alive && dist(o.x, o.y, x, y) < r + o.radius) return false;
    return true;
  }

  /** A moving car on the lanes near the player that `density` measured, picked by how many cars each should carry. */
  private trySpawnTraffic(initial: boolean, density: TrafficDensity, busy?: Busy): boolean {
    const g = this.g;
    const f = g.focus();
    const far = busy ? busy.def.reach * M : this.reach;
    for (let tries = 0; tries < 14; tries++) {
      const share = density.pick(() => g.rng.next());
      if (!share) return false;
      const e = share.edge;
      const t = share.t0 + (share.t1 - share.t0) * g.rng.next();
      const lane = Math.floor(g.rng.next() * e.lanes);
      const off = laneOffset(e, lane);
      const x = e.from.x + (e.to.x - e.from.x) * t - e.dirY * off,
        y = e.from.y + (e.to.y - e.from.y) * t + e.dirX * off;
      const d = dist(x, y, f.x, f.y);
      if (d > far || d < (initial ? 14 * M : SPAWN_MIN)) continue;
      if (!initial) {
        // out of sight (and near enough to be kept), or on a busy road far ahead in the haze
        if (g.camera.isVisible(x, y, 8 * M)) {
          if (!busy || d < WORLD_CONFIG.ambient.popInBeyond * M) continue;
        } else if (d > this.despawn - 10 * M) continue;
      }
      if (!this.clearAt(x, y, 5 * M)) continue;
      const def = g.rng.weighted(VEHICLES, (v) => v.trafficWeight);
      if (!def) return false;
      // lorries keep to the big roads, and a trailer needs room behind its tractor
      if (def.roads && !(def.roads as readonly string[]).includes(e.road.cls)) continue;
      const angle = Math.atan2(e.dirY, e.dirX);
      const behind = Hitches.trailerSpot(def, x, y, angle);
      if (behind && (!this.clearAt(behind.x, behind.y, 7 * M) || (!initial && g.camera.isVisible(behind.x, behind.y, 8 * M)))) continue;
      const v = g.spawnVehicle(def.id, x, y, angle);
      v.driver = 'ai';
      v.driverType = def.driver;
      v.brain = makeBrain('traffic');
      v.brain.edge = e;
      v.brain.lane = lane;
      v.brain.cruise = g.rng.range(0.72, 1.02);
      const s = e.road.speed * v.brain.cruise * 0.7;
      v.vx = e.dirX * s;
      v.vy = e.dirY * s;
      return true;
    }
    return false;
  }

  /**
   * Parking from the aerial photos: every spot near the player where a real car stands
   * gets one, nearest first. New ones appear out of sight or far off (or at the start).
   */
  private fillPhotoParking(parked: number, initial: boolean): void {
    const g = this.g;
    const cfg = WORLD_CONFIG.ambient;
    const f = g.focus();
    const reach = cfg.photoParkedRadius * M;
    const near = this.parking.within(f.x, f.y, reach, (this.nearSpots.length = 0, this.nearSpots));
    near.sort((a, b) => dist(a.x, a.y, f.x, f.y) - dist(b.x, b.y, f.x, f.y));
    let budget = initial ? cfg.photoParkedMax : 3;
    for (const spot of near) {
      if (parked >= cfg.photoParkedMax || budget <= 0) return;
      const d = dist(spot.x, spot.y, f.x, f.y);
      if (d > reach) return;
      if (spot.used) continue;
      if (!initial && d < cfg.photoParkedPopIn * M && g.camera.isVisible(spot.x, spot.y, 4 * M)) continue;
      if (!this.clearAt(spot.x, spot.y, 2.0 * M)) continue;
      const def = g.rng.weighted(VEHICLES, (v) => v.parkedWeight);
      if (!def) return;
      const v = g.spawnVehicle(def.id, spot.x, spot.y, spot.angle + g.rng.range(-0.03, 0.03));
      v.parked = true;
      spot.used = true;
      this.spots.set(v, spot);
      parked++;
      budget--;
    }
  }

  private trySpawnParked(initial: boolean): boolean {
    const g = this.g;
    if (this.parking.empty) return false;
    const f = g.focus();
    for (let tries = 0; tries < 16; tries++) {
      const spot = this.parking.pick(f.x, f.y, 150 * M, () => g.rng.next());
      if (!spot) return false;
      if (spot.used) continue;
      const d = dist(spot.x, spot.y, f.x, f.y);
      if (d > 150 * M || (!initial && d < 45 * M)) continue;
      if (!initial && g.camera.isVisible(spot.x, spot.y, 6 * M)) continue;
      if (!this.clearAt(spot.x, spot.y, 2.2 * M)) continue;
      const def = g.rng.weighted(VEHICLES, (v) => v.parkedWeight);
      if (!def) return false;
      const v = g.spawnVehicle(def.id, spot.x, spot.y, spot.angle + g.rng.range(-0.04, 0.04));
      v.parked = true;
      spot.used = true;
      this.spots.set(v, spot);
      return true;
    }
    return false;
  }

  /** Put the AI driver on the street next to the car (hijack / bail-out). */
  ejectDriver(v: Vehicle): Npc | null {
    if (v.driver !== 'ai') return null;
    const g = this.g;
    let p = v.localToWorld(0.1 * v.halfL, -(v.halfW + 0.7 * M));
    if (g.world.isInsideBuilding(p.x, p.y)) p = v.localToWorld(0.1 * v.halfL, v.halfW + 0.7 * M);
    const npc = g.spawnNpc(v.driverType || v.def.driver, p.x, p.y, { angle: v.angle });
    v.driver = 'none';
    if (v.brain?.kind === 'pursuit') {
      // a pulled-out officer keeps chasing on foot
      npc.homeVehicle = null;
      npc.tag = v.tag;
    }
    v.brain = null;
    v.sirenOn = false;
    return npc;
  }

  private bail(v: Vehicle): void {
    const g = this.g;
    if (v.brain?.kind === 'pursuit' && v.brain.state !== 'deployed' && v.brain.crewLeft > 1) {
      // response crews pile out of a burning unit
      const b = v.brain;
      for (let i = 1; i < b.crewLeft; i++) {
        const p = v.localToWorld(-0.3 * v.halfL, (i % 2 ? 1 : -1) * (v.halfW + 0.7 * M));
        const npc = g.spawnNpc(v.def.crew[i % v.def.crew.length] ?? v.def.driver, p.x, p.y, { angle: v.angle });
        npc.tag = v.tag;
      }
    }
    const npc = this.ejectDriver(v);
    if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, g.rng.range(8, 12));
    v.brain = null;
  }

  /** A civilian car got rammed hard by the player. */
  onRammed(v: Vehicle): void {
    if (v.brain?.kind === 'traffic' && v.brain.faction === 'civ') v.brain.panic = this.g.rng.range(5, 9);
  }

  /** A fright nearby (a car blowing up, a horn): drivers floor it. */
  panicNear(x: number, y: number, radius: number): void {
    for (const v of this.g.vehicleGrid.queryRadius(x, y, radius)) {
      if (v.brain?.kind === 'traffic' && v.brain.faction === 'civ' && dist(v.x, v.y, x, y) < radius) v.brain.panic = this.g.rng.range(5, 9);
    }
  }
}
