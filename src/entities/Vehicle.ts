import { M, approach, clamp, clamp01, damp, hash32 } from '../core/math';
import type { Vec2 } from '../core/math';
import { MOTORBIKES } from '../data/bikes';
import { ICE } from '../data/frost';
import type { VehicleDef } from '../data/vehicles';
import type { NavEdge, NavNode } from '../world/NavGraph';
import { bikeSteer, bikeWheelbase, wheelieOf, wheeliePull } from './bikeRide';
import { Entity } from './Entity';
import { driftBlend, driftStep, helperSteer } from './driftModel';
import { fly, newFlight } from './flight';
import type { Flight } from './flight';
import { newHose, slewHose } from './hose';
import type { Hose } from './hose';
import type { Npc } from './Npc';

export interface DriveInput {
  /** -1 (reverse / brake when rolling forward) … 1 (accelerate). */
  throttle: number;
  /** 0..1 pure braking, never reverses (used by AI drivers). */
  brake: number;
  /** -1 (left) … 1 (right). */
  steer: number;
  handbrake: boolean;
  /** A plane's nose: -1 (push it down) … 1 (pull it up). */
  pitch: number;
}

/** AI controller state attached to a vehicle (see systems/VehicleAI.ts). */
export interface VehicleBrain {
  /**
   * Traffic, a pursuit unit, a fire engine sent to a fire (`systems/FireBrigade.ts`), or a car
   * a quest sends somewhere (`drive`: `systems/Errands.ts`).
   */
  kind: 'traffic' | 'pursuit' | 'brigade' | 'errand';
  /** Who a pursuit unit works for (the player it chases is the vehicle's `owner`). */
  faction: 'civ' | 'police' | 'gang';
  // lane following
  edge: NavEdge | null;
  next: NavEdge | null;
  lane: number;
  cruise: number;
  // pursuit
  path: NavNode[];
  pathI: number;
  repath: number;
  /** 'turning': an errand's car turning round, backing out with the wheel the other way (`systems/Errands.ts`). */
  state: 'drive' | 'deployed' | 'leaving' | 'turning';
  crewOut: Npc[];
  crewLeft: number;
  deployTimer: number;
  // a fire engine: the fire it was sent to (`FireBrigade`) and the burning car it puts out (ids; 0: none)
  call: number;
  target: number;
  // a car sent somewhere: where (world px), how hard it drives (1: its usual); `lineUp`: waiting at
  // a start, it turns round to face its way meanwhile (a race's rival)
  goalX: number;
  goalY: number;
  pace: number;
  lineUp: boolean;
  // shared
  stuck: number;
  reversing: number;
  waiting: number;
  honk: number;
  panic: number;
  /** How far over to the kerb it has pulled for a siren, 0..1. */
  aside: number;
  /** Getting past a slower car (`pace.overtake`): seconds before it may change lanes again, and how far it rides over the line to the next lane, 0..1. */
  pass: number;
  split: number;
  blockedBy: number;
}

/**
 * A dent in a car's body (looks only: `systems/Dents.ts`). Numbers on the grid the
 * shared world sends them on, so every browser draws the same: where, in the car's own
 * frame (m, to the cm: x forward, y to the right, z above the road), which way the
 * metal was pushed (`a`, radians in that frame, in 256ths of a turn) and how deep (m, to the mm).
 */
export interface Dent {
  x: number;
  y: number;
  z: number;
  a: number;
  depth: number;
}

/** The engine's revs (0.18 idle .. about 1) and gear at a speed (px/s) and throttle: a pretend gearbox, for the sound. */
export function engineRevs(d: VehicleDef, speed: number, throttle: number): { rpm: number; gear: number } {
  const r = clamp01(Math.abs(speed) / (d.maxSpeed * M));
  const gears = d.engine.gears ?? 4;
  const gear = Math.min(gears - 1, Math.floor(r * gears));
  return { rpm: 0.18 + (r * gears - gear) * 0.5 + r * 0.32 + Math.abs(throttle) * 0.08, gear };
}

/** A car's steering lock (radians) at a speed (px/s): it shrinks the faster it goes. Not a bike's (`bikeSteer`). */
export const steerLock = (d: VehicleDef, speed: number): number => d.steer / (1 + Math.pow(Math.abs(speed) / (9 * M), 1.5));
/** A car's wheelbase as its steering reads it (px). */
const carWheelbase = (d: VehicleDef): number => d.length * M * 0.6;

/** The fastest a car may go (px/s) and still turn a circle of `radius` (px) on its lock; 0 when not even at a crawl. */
export function turnSpeed(d: VehicleDef, radius: number): number {
  const need = Math.atan(carWheelbase(d) / Math.max(radius, 1));
  if (need >= d.steer) return 0;
  return 9 * M * Math.pow(d.steer / need - 1, 2 / 3);
}

export function makeBrain(kind: VehicleBrain['kind'], faction: VehicleBrain['faction'] = 'civ'): VehicleBrain {
  return {
    kind, faction, edge: null, next: null, lane: 0, cruise: 1, path: [], pathI: 0, repath: 0, state: 'drive',
    crewOut: [], crewLeft: 0, deployTimer: 0, call: 0, target: 0, goalX: 0, goalY: 0, pace: 1, lineUp: false, stuck: 0, reversing: 0, waiting: 0, honk: 0, panic: 0, aside: 0, pass: 0, split: 0, blockedBy: 0,
  };
}

/**
 * Arcade 2D car: throttle / brake along the heading, limited lateral grip (so it
 * slides and drifts when asked for more than the tyres give), bicycle-model
 * steering, plus a free "spin" term fed by collision impulses.
 */
export class Vehicle extends Entity {
  readonly kind = 'vehicle' as const;
  readonly def: VehicleDef;
  color: string;
  readonly halfL: number;
  readonly halfW: number;
  readonly mass: number;
  readonly inertia: number;

  input: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0 };
  /** Current front-wheel angle (radians), used by physics and the sprite. */
  steerAngle = 0;
  /** Angular velocity from impacts (rad/s); decays. */
  spin = 0;
  /** Total angular velocity last step. */
  omega = 0;
  /** Signed forward speed and sideways slip (px/s). */
  speed = 0;
  slip = 0;
  /** 0..1 tyre slide intensity (skid marks + screech). */
  skid = 0;
  braking = false;
  reversing = false;
  rpm = 0;
  /** The gear the engine note is in (0 = first), from the speed and the car's `engine.gears`. */
  gear = 0;

  health: number;
  onFire = false;
  fireTimer = 0;
  /** Burnt-out shell: a static obstacle. */
  wreck = false;
  wreckTime = 0;
  /** How much of a wreck still burns, 0..1 (`FIRE.wreckBurns`); water puts it out (`systems/Hoses.ts`). */
  fire = 0;
  /** Seconds of water a burning car has had (it goes out at `FIRE.water.save`). */
  doused = 0;
  /** Set when an explosion should set this vehicle off shortly (chain reactions). */
  chainTimer = -1;
  lastHitByPlayer = false;
  /** The player (`Slot.id`) who last hit it, 0: nobody. */
  lastHitBy = 0;
  /** Where its body was hit (looks only), changed by `systems/Dents.ts` alone. */
  dents: Dent[] = [];
  /**
   * Which parts of its body hang loose or are gone (looks only): two bits a part, in the
   * order of `CAR_PARTS.parts` (0 whole, 1 loose, 2 gone), changed by `systems/CarParts.ts` alone.
   */
  parts = 0;
  /** How far each part is on its way off (0 whole, 1 loose, 2 gone); kept only where the game decides. */
  partWear: number[] = [];
  /** Goes up whenever `dents` or `parts` change: the view and the snapshot look only at this. */
  dentRev = 0;

  /** A motorbike that went down in a crash: it lies on its side until someone rides it again. */
  fallen = false;
  /** A plane's height, climb, bank and throttle lever (`entities/flight.ts`); null for everything else. */
  readonly flight: Flight | null;
  /** A water cannon on its roof (`entities/hose.ts`); null for everything else. */
  readonly hose: Hose | null;

  /** 'player' (a player drives it: `driverSlot`), 'ai' (see brain) or empty. */
  driver: 'none' | 'player' | 'ai' = 'none';
  /** The player (`Slot.id`) at the wheel while `driver` is 'player'; 0 otherwise. */
  driverSlot = 0;
  brain: VehicleBrain | null = null;
  /** NPC type that climbs out when the AI driver bails or is pulled out. */
  driverType = '';
  /** Quest followers riding along. */
  passengers: Npc[] = [];
  sirenOn = false;
  hornTimer = 0;
  /** Player has driven it at least once (no longer "stolen" on entry). */
  playerOwned = false;
  parked = false;
  /** Never despawned by the ambient systems (quest vehicles). */
  persistent = false;
  /** Ids of the trailer it pulls and of the tractor unit pulling it (0: none), kept by systems/Hitches.ts. */
  trailerId = 0;
  towedById = 0;
  /** A trailer behind a driven tractor: on the road like a driven car (lights, giving way), set by Hitches. */
  hauled = false;
  /** Sim time the player last touched it. */
  lastUsed = -999;
  /** Surface modifier set by the physics system: 1 = tarmac. */
  surface = 1;
  /** How icy the ground under it is (0 dry, 1 a patch of ice), set by the physics system (`g.ice`). */
  ice = 0;
  /** Seconds its engine stays frozen (an Айсберг's hit): no pull (`systems/Ice.ts`). */
  engineFrozen = 0;
  /** Previous rear-wheel positions for skid mark segments. */
  skidPrev: (Vec2 | null)[] = [null, null];
  smokeTimer = 0;
  impactCooldown = 0;

  constructor(id: number, def: VehicleDef, color: string) {
    super(id);
    this.def = def;
    this.color = color;
    this.halfL = (def.length * M) / 2;
    this.halfW = (def.width * M) / 2;
    this.radius = Math.hypot(this.halfL, this.halfW);
    this.mass = def.mass;
    this.inertia = (def.mass * (def.length * def.length + def.width * def.width) * M * M) / 12 * 1.3;
    this.health = def.health;
    this.flight = def.plane ? newFlight() : null;
    this.hose = def.hose ? newHose(def.hose) : null;
  }

  override beginStep(): void {
    super.beginStep();
    const f = this.flight;
    if (f) {
      f.pz = f.z;
      f.pbank = f.bank;
    }
    if (this.hose) this.hose.pyaw = this.hose.yaw;
  }

  /** Someone drives it, or it is a trailer behind a driven tractor. */
  get occupied(): boolean {
    return this.driver !== 'none' || this.hauled;
  }
  get healthFrac(): number {
    return clamp01(this.health / this.def.health);
  }

  /** Corners in world space: front-right, front-left, rear-left, rear-right. */
  corners(out: Vec2[]): Vec2[] {
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    const hl = this.halfL,
      hw = this.halfW;
    const set = (i: number, lx: number, ly: number): void => {
      const p = out[i] ?? (out[i] = { x: 0, y: 0 });
      p.x = this.x + lx * c - ly * s;
      p.y = this.y + lx * s + ly * c;
    };
    set(0, hl, hw);
    set(1, hl, -hw);
    set(2, -hl, -hw);
    set(3, -hl, hw);
    return out;
  }

  /** World position of a point given in the car's local frame (x forward, y right). */
  localToWorld(lx: number, ly: number): Vec2 {
    const c = Math.cos(this.angle),
      s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  /** @returns true when this hit destroyed the vehicle's engine (it catches fire). */
  damage(amount: number, byPlayer: boolean): boolean {
    if (this.wreck || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    if (byPlayer) this.lastHitByPlayer = true;
    if (this.health <= 0 && !this.onFire) {
      this.health = 0;
      this.onFire = true;
      this.fireTimer = 2.6 + (hash32(this.id) % 1000) * 0.0012;
      return true;
    }
    return false;
  }

  /** Integrate one fixed step. */
  update(dt: number): void {
    if (this.hornTimer > 0) this.hornTimer -= dt;
    if (this.impactCooldown > 0) this.impactCooldown -= dt;
    if (this.hose) slewHose(this, dt);
    // a plane flies by its own physics
    if (this.flight) return fly(this, dt);
    const d = this.def;
    const cos = Math.cos(this.angle),
      sin = Math.sin(this.angle);
    let vf = this.vx * cos + this.vy * sin;
    let vl = -this.vx * sin + this.vy * cos;
    const inp = this.input;
    const dead = this.wreck || this.onFire;
    const engineHealth = this.healthFrac < 0.3 ? 0.78 : 1;
    const maxV = d.maxSpeed * M * engineHealth * (this.surface < 1 ? 0.72 : 1);
    const throttle = dead ? 0 : clamp(inp.throttle, -1, 1);
    // on ice the tyres hold little: the engine spins them, the brakes lock them, the car slides on
    const ice = this.ice;
    const pull = 1 - (1 - ICE.pull) * ice,
      brakes = 1 - (1 - ICE.brake) * ice;
    // a bike's front wheel up in the air: it pulls a little less at the balance point
    const accel = d.accel * M * engineHealth * pull * (d.bike ? wheeliePull(wheelieOf(d, throttle, vf, false)) : 1);
    const parkedBrake = this.driver === 'none';
    const vf0 = vf;

    this.braking = false;
    this.reversing = false;
    if (throttle > 0) {
      if (vf < -0.4 * M) {
        vf = approach(vf, 0, d.brake * M * brakes * dt);
        this.braking = true;
      } else if (vf < maxV) {
        const r = clamp01(vf / maxV);
        vf += accel * throttle * (1 - r * r * r) * dt;
      }
    } else if (throttle < 0) {
      if (vf > 0.5 * M) {
        vf = approach(vf, 0, d.brake * M * brakes * -throttle * dt);
        this.braking = true;
      } else {
        this.reversing = true;
        // reverse pulls nearly as hard as first gear, easing off near its top speed
        const r = clamp01(-vf / (d.reverseSpeed * M));
        if (r < 1) vf += accel * 0.9 * throttle * (1 - r * r) * dt;
      }
    }
    if (inp.brake > 0 && !dead) {
      vf = approach(vf, 0, d.brake * M * brakes * inp.brake * dt);
      this.braking = Math.abs(vf) > 0.3 * M || inp.brake > 0.5;
    }
    // rolling resistance, engine braking and rough ground
    // a bike down on its side scrapes to a stop
    const coast = this.fallen ? MOTORBIKES.throw.bikeSlide : (throttle === 0 ? 1.9 : 0.35) + (this.surface < 1 ? 1.6 : 0) + (parkedBrake || dead ? 7 : 0);
    vf = approach(vf, 0, coast * M * (1 - (1 - ICE.coast) * ice) * dt);
    vf -= vf * 0.05 * dt;
    if (vf > maxV) vf = approach(vf, maxV, 6 * M * dt);

    const handbrake = inp.handbrake && !parkedBrake;
    const dr = dead || d.bike ? undefined : d.drift;
    if (handbrake && !dr) vf = approach(vf, 0, 5.5 * M * brakes * dt);
    // a car built to drift works out its tyres (`driftModel.ts`) once it moves fast enough
    const w = dr ? driftBlend(vf) : 0;

    // lateral grip is finite: ask for more and the tyres let go
    this.slip = vl;
    const vlIn = vl;
    const grip = (handbrake ? d.driftGrip : d.grip) * M * (this.surface < 1 ? 0.7 : 1) * (1 - (1 - ICE.grip) * ice);
    vl = approach(vl, 0, grip * dt);

    const absVf = Math.abs(vf);
    const slideMs = Math.abs(this.slip) / M;
    let skid = clamp01((slideMs - 1.7) / 4.5);
    if (handbrake && absVf > 3.5 * M) skid = Math.max(skid, 0.75);
    if (this.braking && absVf > 13 * M && (inp.brake > 0.9 || throttle < -0.9)) skid = Math.max(skid, 0.35);

    let wheelbase: number;
    if (d.bike) {
      // a bike leans into the turn, and the lean makes it (entities/bikeRide.ts)
      this.steerAngle = bikeSteer(d, vf, this.steerAngle, dead ? 0 : inp.steer, dt);
      wheelbase = bikeWheelbase(d) * M;
    } else if (dr) {
      // its wheels steer as the driver turns them, plus the counter-steer the wheels find themselves
      const lock = dr.lock / (1 + Math.pow(absVf / (14 * M), 1.5));
      const want = clamp(clamp(inp.steer, -1, 1) * lock + helperSteer(dr, vf, vlIn), -dr.lock, dr.lock);
      this.steerAngle = approach(this.steerAngle, want, dr.rate * dt);
      wheelbase = carWheelbase(d);
    } else {
      // steering: lock shrinks with speed
      this.steerAngle = approach(this.steerAngle, clamp(inp.steer, -1, 1) * steerLock(d, absVf), 3.6 * dt);
      wheelbase = carWheelbase(d);
    }
    const steerOmega = (vf * Math.tan(this.steerAngle)) / wheelbase;
    if (dr && w > 0) {
      // the yaw rate is a state of its own (`spin`): knocks add to it, the tyres turn it
      const st = driftStep(d, dr, { vf, vl: vlIn, r: this.spin, spinning: 0 }, ((vf - vf0) / dt) / M, this.steerAngle, handbrake, throttle, dt);
      const kinSpin = clamp(damp(this.spin, 0, 3.2, dt), -7, 7);
      vl = vl + (st.vl - vl) * w;
      vf = vf + (st.vf - vf) * w;
      this.spin = (steerOmega + kinSpin) * (1 - w) + st.r * w;
      this.omega = this.spin;
      if (st.spinning > 1 && throttle > 0.3 && absVf > 2 * M) skid = Math.max(skid, 0.55);
    } else {
      this.spin = clamp(damp(this.spin, 0, 3.2, dt), -7, 7);
      this.omega = steerOmega + this.spin;
    }
    this.skid = this.surface < 1 ? skid * 0.5 : skid;

    this.vx = cos * vf - sin * vl;
    this.vy = sin * vf + cos * vl;
    this.angle += this.omega * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = vf;

    // pseudo gearbox for the engine note
    const revs = engineRevs(d, absVf, throttle);
    this.gear = revs.gear;
    this.rpm = damp(this.rpm, dead ? 0 : revs.rpm, 9, dt);
  }
}
