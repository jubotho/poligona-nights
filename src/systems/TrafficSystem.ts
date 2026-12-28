import type { Game } from '../Game';
import { M, dist, hash32 } from '../core/math';
import type { Vec2 } from '../core/math';
import { NearPicker } from '../core/NearPicker';
import type { Npc } from '../entities/Npc';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { FIRE } from '../data/fire';
import { WORLD_CONFIG } from '../data/world';
import type { BusyRoad } from '../data/world';
import { VEHICLES } from '../data/vehicles';
import type { VehicleDef } from '../data/vehicles';
import { laneOffset } from '../world/NavGraph';
import type { NavEdge, NavRoad } from '../world/NavGraph';
import type { RoadClass } from '../world/OsmParser';
import type { ParkingSpot } from '../world/WorldMap';
import { Hitches } from './Hitches';
import { LaneIndex, TrafficDensity } from './TrafficDensity';
import { drivePursuit, driveTraffic } from './VehicleAI';
import { driveErrand } from './Errands';

const SPAWN_MIN = 62 * M;
/** Moving cars out of sight are cleared away this far beyond `traffic.reach`. */
const DESPAWN_BEYOND = 25 * M;
/** The lanes round a player are measured again once they have moved this far. */
const REMEASURE = 10 * M;
/** How far ahead of a moving player their circle of moving cars sits (`traffic.lead`). */
const LEAD = WORLD_CONFIG.ambient.traffic.lead;
/** Those that go their rounds (`RoundDef`): each kind comes in a number of its own, not in the mix of the traffic. */
const ON_ROUNDS: VehicleDef[] = VEHICLES.filter((d) => d.round);
/** Cars per km of lane → cars per world px of lane. */
const PER_KM = 1 / (1000 * M);

/** A road that is never empty: its name and its lanes. */
interface BusyDef {
  def: BusyRoad;
  edges: LaneIndex;
}

/** A busy road's lanes near one player, and how many cars drive on them now. */
interface Busy {
  def: BusyRoad;
  density: TrafficDensity;
  count: number;
}

/** The streets round one player: the lanes measured there and the cars on them now. */
interface Area {
  density: TrafficDensity;
  busy: Busy[];
  measured: { x: number; y: number; scale: number };
  moving: number;
  parked: number;
  /** Of each kind on its rounds (`ON_ROUNDS`): how many are near them, and seconds until the next may come. */
  rounds: { count: number; next: number }[];
}

/**
 * Keeps civilian cars flowing along the real road graph around every player, as many
 * per km of lane as each road class gets (`WORLD_CONFIG.ambient.traffic`, scaled by
 * the hour of the day), fills parking spots with parked cars, and runs every AI
 * driver's brain. Busy roads (`ambient.busyRoads`) keep their own count. Each player
 * has an area of their own; a car goes only once it is far from all of them and seen
 * by none.
 */
export class TrafficSystem {
  /**
   * Where cars may appear, from the map: worked out the first time the streets are filled,
   * so a page that only draws the server's world (and holds only part of the map) never does.
   */
  private picks: { lanes: LaneIndex; busyDefs: BusyDef[]; parking: NearPicker<ParkingSpot>; photoSpots: boolean; stops: NearPicker<Vec2> } | null = null;
  private readonly reach = WORLD_CONFIG.ambient.traffic.reach * M;
  private readonly despawn = this.reach + DESPAWN_BEYOND;
  /** The areas round the players, by `Slot.id` (0: the start, before anyone is there). */
  private readonly areas = new Map<number, Area>();
  private readonly busyByRoad = new Map<NavRoad, number>();
  private spots = new Map<Vehicle, ParkingSpot>();
  private nearSpots: ParkingSpot[] = [];
  /** Where the players are (their hero or car). */
  private foci: Vec2[] = [];
  /** The middle of each player's circle of moving cars: a little ahead of them (`ahead`). */
  private centres: Vec2[] = [];
  /** Road classes where a new car may appear in sight, far ahead (`traffic.popIn`). */
  private readonly popIn = new Set<string>(WORLD_CONFIG.ambient.traffic.popIn);
  private timer = 0;
  /** Cars driven with the siren on, a unit's or a player's (civilians make way for them). */
  sirens: Vehicle[] = [];
  /** When a driver last sounded the horn (`WORLD_CONFIG.ambient.honk.gap`). */
  lastHonk = -Infinity;
  private clearing = 0;

  constructor(private readonly g: Game) {}

  private fromMap(): NonNullable<TrafficSystem['picks']> {
    if (this.picks) return this.picks;
    const g = this.g;
    // spawn places are looked up around each player, so the size of the map does not matter
    return (this.picks = {
      parking: new NearPicker(g.world.parkingSpots, (p) => p, 50 * M),
      stops: new NearPicker<Vec2>(g.world.busStops, (p) => p, 50 * M),
      photoSpots: g.world.parkingSpots.some((p) => p.photo),
      busyDefs: WORLD_CONFIG.ambient.busyRoads.map((def) => {
        const names = def.name.split('|');
        return { def, edges: new LaneIndex(g.world.nav.edges.filter((e) => e.traffic && names.some((n) => e.road.name.includes(n))), 50 * M) };
      }),
      lanes: new LaneIndex(g.world.nav.edges.filter((e) => e.traffic && this.busyOf(e) < 0), 50 * M),
    });
  }
  private get lanes(): LaneIndex {
    return this.fromMap().lanes;
  }
  private get busyDefs(): BusyDef[] {
    return this.fromMap().busyDefs;
  }
  private get parking(): NearPicker<ParkingSpot> {
    return this.fromMap().parking;
  }
  /** The parking places within `r` of a point. */
  spotsNear(x: number, y: number, r: number): ParkingSpot[] {
    return this.parking.within(x, y, r, []);
  }
  /** The bus stops in the cells within `r` of a point, into `out`. */
  stopsNear(x: number, y: number, r: number, out: Vec2[]): Vec2[] {
    return this.fromMap().stops.within(x, y, r, out);
  }
  /** The parking spots are where the aerial photos show real cars. */
  private get photoSpots(): boolean {
    return this.fromMap().photoSpots;
  }

  /** The area round a player (made the first time they need one). */
  private area(id: number): Area {
    let a = this.areas.get(id);
    if (a) return a;
    const perKm = WORLD_CONFIG.ambient.traffic.perKm;
    a = {
      density: new TrafficDensity(this.lanes, (e) => (perKm[e.road.cls as RoadClass] ?? 0) * PER_KM),
      busy: this.busyDefs.map((b) => ({ def: b.def, density: new TrafficDensity(b.edges, () => b.def.perKm * PER_KM), count: 0 })),
      measured: { x: NaN, y: NaN, scale: -1 },
      moving: 0,
      parked: 0,
      rounds: ON_ROUNDS.map(() => ({ count: 0, next: 0 })),
    };
    this.areas.set(id, a);
    return a;
  }

  /** Measure the lanes round a player again when they moved or the hour changed. */
  private measure(a: Area, f: Vec2): void {
    const scale = this.g.clock.traffic;
    const m = a.measured;
    if (scale === m.scale && dist(f.x, f.y, m.x, m.y) < REMEASURE) return;
    m.x = f.x;
    m.y = f.y;
    m.scale = scale;
    a.density.around(f, this.reach, scale);
    for (const b of a.busy) b.density.around(f, b.def.reach * M, scale);
  }

  /** The busy road an edge belongs to (its index in `busyDefs`), -1 for none. */
  private busyOf(e: NavEdge | null | undefined): number {
    const defs = WORLD_CONFIG.ambient.busyRoads;
    if (!e || defs.length === 0) return -1;
    let b = this.busyByRoad.get(e.road);
    if (b === undefined) {
      b = defs.findIndex((def) => def.name.split('|').some((n) => e.road.name.includes(n)));
      this.busyByRoad.set(e.road, b);
    }
    return b;
  }

  /** How far the nearest player is (or, with `centres`, the nearest middle of a circle of moving cars). */
  private nearest(x: number, y: number, of: Vec2[] = this.foci): number {
    let d = Infinity;
    for (const f of of) d = Math.min(d, dist(x, y, f.x, f.y));
    return d;
  }

  /**
   * The middle of a player's circle of moving cars: ahead of them along the way they move,
   * `lead.seconds` of their speed and at most `lead.max` metres, so a player driving down a
   * street finds it full ahead of them, not behind (where new cars may appear unseen).
   */
  private ahead(f: Vec2 & { vx: number; vy: number }): Vec2 {
    const v = Math.hypot(f.vx, f.vy);
    if (v < 1e-3) return { x: f.x, y: f.y };
    const k = Math.min(v * LEAD.seconds, LEAD.max * M) / v;
    return { x: f.x + f.vx * k, y: f.y + f.vy * k };
  }

  /** Populate the streets around a point without caring about the camera (game start). */
  prefill(f: Vec2): void {
    // as many as the streets keep afterwards, so they do not thin out after the first minute
    this.foci = [f];
    this.centres = [f];
    const a = this.area(0);
    a.measured.scale = -1;
    this.measure(a, f);
    const fill = (density: TrafficDensity, busy?: Busy): void => {
      let left = Math.round(density.target);
      for (let i = 0; i < left * 3 && left > 0; i++) if (this.trySpawnTraffic(true, f, f, density, busy)) left--;
    };
    fill(a.density);
    for (const b of a.busy) fill(b.density, b);
    if (this.photoSpots) this.fillPhotoParking(f, 0, true);
    else for (let i = 0; i < 60; i++) this.trySpawnParked(f, true);
  }

  update(dt: number): void {
    const g = this.g;
    this.sirens.length = 0;
    for (const v of g.vehicles) {
      if (!v.sirenOn) v.sirenHeld = 0;
      if (!v.alive || !v.sirenOn || v.wreck || v.driver === 'none') continue;
      const { moving, stuck } = WORLD_CONFIG.ambient.siren;
      v.sirenHeld = Math.abs(v.speed) < moving * M ? Math.min(stuck + 2, v.sirenHeld + dt) : Math.max(0, v.sirenHeld - dt * 2);
      this.sirens.push(v);
    }
    this.clearWay(dt);
    for (const v of g.vehicles) {
      if (!v.alive || !v.brain || v.wreck) continue;
      if (v.onFire) {
        this.bail(v);
        continue;
      }
      if (v.brain.kind === 'pursuit') drivePursuit(v, g, dt);
      else if (v.brain.kind === 'brigade') g.brigade.drive(v, dt);
      else if (v.brain.kind === 'tow') g.tow.drive(v, dt);
      else if (v.brain.kind === 'convoy') g.convoys.drive(v, dt);
      else if (v.brain.kind === 'errand') driveErrand(v, g, dt);
      else if (v.driver === 'ai') driveTraffic(v, g, dt);
    }

    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.2;
    // nobody is there: the streets wait for them
    if (g.slots.length === 0) return;
    for (const id of this.areas.keys()) if (!g.slot(id)) this.areas.delete(id);
    const areas = g.slots.map((s) => this.area(s.id));
    const foci = (this.foci = g.slots.map((s) => s.focus()));
    const centres = (this.centres = g.slots.map((s) => this.ahead(s.player.vehicle ?? s.player)));
    for (const a of areas) {
      a.moving = a.parked = 0;
      for (const r of a.rounds) r.count = 0;
      for (const b of a.busy) b.count = 0;
    }
    for (const v of g.vehicles) {
      if (!v.alive || v.towedById) continue; // a trailer comes and goes with its tractor (Hitches)
      const d = this.nearest(v.x, v.y);
      const trailer = v.trailerId ? g.hitches.trailerOf(v) : null;
      const hidden = !g.anyoneSees(v.x, v.y, v.radius + 2 * M) && !(trailer && g.anyoneSees(trailer.x, trailer.y, trailer.radius + 2 * M));
      if (v.wreck) {
        // one still burning stays for the fire brigade (`FIRE.keepBurning`)
        if (v.fire > 0 && v.wreckTime < FIRE.keepBurning && d < FIRE.near * M) continue;
        if ((v.wreckTime > 40 && hidden) || v.wreckTime > 120) this.remove(v);
        continue;
      }
      if (v.persistent || v.driver === 'player') continue;
      const ambient = v.brain?.kind === 'traffic';
      if (ambient && v.brain!.faction === 'civ') {
        const gone = v.brain!.state === 'leaving';
        if ((this.nearest(v.x, v.y, centres) > this.despawn || (gone && d > 45 * M) || v.brain!.waiting > 22) && hidden) {
          this.remove(v);
          continue;
        }
        // a car on a busy road near a player counts for that road, not for the rest
        const busy = this.busyOf(v.brain!.edge);
        for (let i = 0; i < areas.length; i++) {
          const a = areas[i]!,
            di = dist(v.x, v.y, centres[i]!.x, centres[i]!.y);
          if (v.def.round && di < this.despawn) a.rounds[ON_ROUNDS.indexOf(v.def)]!.count++;
          const b = busy >= 0 ? a.busy[busy]! : null;
          if (b && di < b.def.reach * M) b.count++;
          else if (di < this.reach) a.moving++;
        }
      } else if (ambient && hidden && d > 60 * M) {
        // police / crews that stood down drive off and vanish
        this.remove(v);
        continue;
      } else if (!v.brain) {
        // parked or abandoned
        const recentlyUsed = g.time - v.lastUsed < 90;
        // photo parking keeps cars only round the players, so the nearest spots always have theirs
        // a motorbike its rider came off lies where it fell only while someone sees it
        const far = v.fallen && !v.occupied ? 40 * M : this.photoSpots && v.parked ? (WORLD_CONFIG.ambient.photoParkedRadius + 30) * M : this.despawn + 30 * M;
        if (d > far && hidden && !recentlyUsed) {
          this.remove(v);
          continue;
        }
        if (v.parked) for (let i = 0; i < areas.length; i++) if (!hidden || recentlyUsed || dist(v.x, v.y, foci[i]!.x, foci[i]!.y) <= far) areas[i]!.parked++;
      }
    }
    const cfg = WORLD_CONFIG.ambient;
    for (let i = 0; i < areas.length; i++) {
      const a = areas[i]!,
        f = foci[i]!,
        c = centres[i]!;
      this.measure(a, c);
      if (a.moving < Math.round(a.density.target)) this.trySpawnTraffic(false, c, f, a.density);
      ON_ROUNDS.forEach((def, k) => this.sendRound(def, a.rounds[k]!, a, c, f));
      for (const b of a.busy) if (b.count < Math.round(b.density.target)) this.trySpawnTraffic(false, c, f, b.density, b);
      if (this.photoSpots) this.fillPhotoParking(f, a.parked, false);
      else if (a.parked < cfg.parked) this.trySpawnParked(f, false);
    }
  }

  /** Up to `round.around` of a kind go their rounds near a player, one coming a while after another. */
  private sendRound(def: VehicleDef, r: { count: number; next: number }, a: Area, c: Vec2, f: Vec2): void {
    const g = this.g;
    const { around, every } = def.round!;
    r.next -= 0.2;
    if (r.next > 0 || r.count >= around) return;
    // on the busy road or on the others, as their lanes share the cars
    const roads: [TrafficDensity, Busy?][] = [[a.density], ...a.busy.map((b): [TrafficDensity, Busy] => [b.density, b])];
    const on = g.rng.weighted(roads, ([density]) => density.target);
    const sent = on !== null && this.trySpawnTraffic(false, c, f, on[0], on[1], def);
    r.next = sent ? g.rng.range(every[0], every[1]) : 1;
  }

  /** Off the streets; the parking place it stood on is free again. */
  remove(v: Vehicle): void {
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

  /**
   * A moving car on the lanes of a player's circle (round `c`; the player is at `f`) that
   * `density` measured, picked by how many cars each should carry; `of`: this one only.
   */
  private trySpawnTraffic(initial: boolean, c: Vec2, f: Vec2, density: TrafficDensity, busy?: Busy, of?: VehicleDef): boolean {
    const g = this.g;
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
      const d = dist(x, y, f.x, f.y),
        dc = dist(x, y, c.x, c.y);
      if (dc > far || d < (initial ? 14 * M : SPAWN_MIN)) continue;
      if (!initial) {
        // never under anyone's nose: out of sight (and near enough to be kept), or on a busy or big road far ahead in the haze
        if (this.nearest(x, y) < SPAWN_MIN) continue;
        if (g.anyoneSees(x, y, 8 * M)) {
          if (!(busy || this.popIn.has(e.road.cls)) || this.nearest(x, y) < WORLD_CONFIG.ambient.popInBeyond * M) continue;
        } else if (this.nearest(x, y, this.centres) > this.despawn - 10 * M) continue;
      }
      if (!this.clearAt(x, y, 5 * M)) continue;
      // a busy road has its own mix: the superbikes come out on it
      const def = of ?? g.rng.weighted(VEHICLES, (v) => (busy ? (v.pace?.busyWeight ?? v.trafficWeight) : v.trafficWeight));
      if (!def) return false;
      // lorries keep to the big roads, and a trailer needs room behind its tractor
      if (def.roads && !(def.roads as readonly string[]).includes(e.road.cls)) continue;
      // one on its rounds keeps to the lane by the kerb
      if (def.round && lane > 0) continue;
      const angle = Math.atan2(e.dirY, e.dirX);
      const behind = Hitches.trailerSpot(def, x, y, angle);
      if (behind && (!this.clearAt(behind.x, behind.y, 7 * M) || (!initial && g.anyoneSees(behind.x, behind.y, 8 * M) && !(of && this.nearest(behind.x, behind.y) > WORLD_CONFIG.ambient.popInBeyond * M)))) continue;
      const v = g.spawnVehicle(def.id, x, y, angle, { level: e.road.level });
      v.driver = 'ai';
      v.driverType = def.driver;
      v.brain = makeBrain('traffic');
      v.brain.edge = e;
      v.brain.lane = lane;
      // its share of the road's speed: a quick one rides faster, and faster still on a busy road
      const pace = (busy ? def.pace?.busy : undefined) ?? def.pace?.cruise ?? [0.72, 1.02];
      v.brain.cruise = g.rng.range(pace[0], pace[1]);
      // some superbikes on a busy road ride at a set, far higher speed (`racers`)
      const racers = busy?.def.racers;
      if (racers && def.bike?.kind === 'sport' && g.rng.next() < racers.share) v.brain.cruise = ((racers.kmh / 3.6) * M) / e.road.speed;
      const s = e.road.speed * v.brain.cruise * 0.7;
      v.vx = e.dirX * s;
      v.vy = e.dirY * s;
      return true;
    }
    return false;
  }

  /**
   * Parking from the aerial photos: every spot near a player (at `f`) where a real car
   * stands gets one, nearest first. New ones appear out of sight or far off (or at the start).
   */
  private fillPhotoParking(f: Vec2, parked: number, initial: boolean): void {
    const g = this.g;
    const cfg = WORLD_CONFIG.ambient;
    const reach = cfg.photoParkedRadius * M;
    const near = this.parking.within(f.x, f.y, reach, (this.nearSpots.length = 0, this.nearSpots));
    near.sort((a, b) => dist(a.x, a.y, f.x, f.y) - dist(b.x, b.y, f.x, f.y));
    let budget = initial ? cfg.photoParkedMax : 3;
    for (const spot of near) {
      if (parked >= cfg.photoParkedMax || budget <= 0) return;
      const d = dist(spot.x, spot.y, f.x, f.y);
      if (d > reach) return;
      if (spot.used) continue;
      // a bay drawn over a car park (no photo of it): only some hold a car, always the same ones
      if (!spot.photo && (hash32(Math.imul(Math.round(spot.x), 73856093) ^ Math.imul(Math.round(spot.y), 19349663)) >>> 8) / 0x1000000 >= cfg.bayFill) continue;
      if (!initial && this.nearest(spot.x, spot.y) < cfg.photoParkedPopIn * M && g.anyoneSees(spot.x, spot.y, 4 * M)) continue;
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

  private trySpawnParked(f: Vec2, initial: boolean): boolean {
    const g = this.g;
    if (this.parking.empty) return false;
    for (let tries = 0; tries < 16; tries++) {
      const spot = this.parking.pick(f.x, f.y, 150 * M, () => g.rng.next());
      if (!spot) return false;
      if (spot.used) continue;
      const d = dist(spot.x, spot.y, f.x, f.y);
      if (d > 150 * M || (!initial && this.nearest(spot.x, spot.y) < 45 * M)) continue;
      if (!initial && g.anyoneSees(spot.x, spot.y, 6 * M)) continue;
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
    const npc = g.spawnNpc(v.driverType || v.def.driver, p.x, p.y, { angle: v.angle, beside: v });
    v.driver = 'none';
    if (v.brain?.kind === 'pursuit') {
      // a pulled-out officer keeps chasing on foot
      npc.homeVehicle = null;
      npc.tag = v.tag;
      npc.owner = v.owner;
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
        const npc = g.spawnNpc(v.def.crew[i % v.def.crew.length] ?? v.def.driver, p.x, p.y, { angle: v.angle, beside: v });
        npc.tag = v.tag;
        npc.owner = v.owner;
      }
    }
    const npc = this.ejectDriver(v);
    if (npc && npc.brain === 'civilian') npc.startFlee(v.x, v.y, g.rng.range(8, 12));
    v.brain = null;
  }

  /** A civilian car got rammed hard by a player. */
  onRammed(v: Vehicle): void {
    if (v.brain?.kind === 'traffic' && v.brain.faction === 'civ') v.brain.panic = this.g.rng.range(5, 9);
  }

  /** People in the path of a car with its siren on step out of the way (`WORLD_CONFIG.ambient.siren`). */
  private clearWay(dt: number): void {
    this.clearing -= dt;
    if (this.clearing > 0 || this.sirens.length === 0) return;
    this.clearing = 0.2;
    const { people, side } = WORLD_CONFIG.ambient.siren;
    const ahead = people * M;
    for (const v of this.sirens) {
      if (v.speed < 2 * M) continue;
      const c = Math.cos(v.angle),
        s = Math.sin(v.angle);
      for (const n of this.g.npcGrid.queryRadius(v.x + c * ahead * 0.5, v.y + s * ahead * 0.5, ahead * 0.5 + side * M)) {
        if (!n.active || n.vehicle || n.indoor !== '' || n.level !== v.level || n.brain !== 'civilian' || n.state === 'flee') continue;
        const along = (n.x - v.x) * c + (n.y - v.y) * s;
        const across = -(n.x - v.x) * s + (n.y - v.y) * c;
        // away from the nearest point of the car's way
        if (along > 0 && along < ahead && Math.abs(across) < side * M) n.startFlee(v.x + c * along, v.y + s * along, 1.4);
      }
    }
  }

  /** A fright nearby (a car blowing up, a horn): drivers floor it. */
  panicNear(x: number, y: number, radius: number): void {
    for (const v of this.g.vehicleGrid.queryRadius(x, y, radius)) {
      if (v.brain?.kind === 'traffic' && v.brain.faction === 'civ' && dist(v.x, v.y, x, y) < radius) v.brain.panic = this.g.rng.range(5, 9);
    }
  }
}
