import { M, clamp01, hash32 } from '../core/math';
import type { Vec2 } from '../core/math';
import { usualStation } from '../core/radioDial';
import { vehicleProfile } from '../data/vehicleProfile';
import type { VehicleProfile } from '../data/vehicleProfile';
import type { VehicleDef } from '../data/vehicles';
import type { NavEdge, NavNode } from '../world/NavGraph';
import { Entity } from './Entity';
import { fly, newFlight } from './flight';
import type { Flight } from './flight';
import { driveRoad, rideBike } from './groundRide';
import { newHose, slewHose } from './hose';
import type { Hose } from './hose';
import type { Npc } from './Npc';

export { engineRevs, steerLock, turnSpeed } from './groundRide';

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
   * Traffic, a pursuit unit, a fire engine sent to a fire (`systems/FireBrigade.ts`), a tow
   * truck come for a car (`systems/TowTrucks.ts`), one in a convoy behind its head
   * (`systems/Convoys.ts`), or a car
   * a quest sends somewhere (`drive`: `systems/Errands.ts`).
   */
  kind: 'traffic' | 'pursuit' | 'brigade' | 'errand' | 'tow' | 'convoy';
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
  // a fire engine: the fire it was sent to (`FireBrigade`) and the burning car it puts out; a tow truck: the car it takes (ids; 0: none)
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
  /**
   * Going round what stands in its way (`weave` in `systems/VehicleAI.ts`): what (a vehicle's id,
   * -1 a person, 0 nothing), on which side it passes it (-1 on its left, 1 on its right), and
   * until when it keeps to that side (`g.time`, s).
   */
  blockedBy: number;
  dodge: number;
  dodgeTill: number;
  /** On its rounds: where it stops next (`systems/Rounds.ts`); null for everyone else. */
  round: RoundState | null;
  /** A learner at the wheel (`systems/Learners.ts`); null for everyone else. */
  learner: LearnerState | null;
}

/** How a learner is getting on (seconds). */
export interface LearnerState {
  /** How long the engine is still dead. */
  stall: number;
  /** They have managed to pull away this time. */
  off: boolean;
  /** Until a horn frightens them again. */
  calm: number;
}

/** How a vehicle on its rounds stands with its stops (world px, seconds). */
export interface RoundState {
  /** The stop ahead it is making for or stands at, and the last one served. */
  stop: Vec2 | null;
  served: Vec2 | null;
  /** Seconds left at the stop (0: not standing at one), and until it looks for the next one. */
  wait: number;
  look: number;
  /** How far it still goes before it stops, when it stops every so often (px). */
  left: number;
  /** How far over to the kerb it is, 0..1. */
  over: number;
  /** Someone waved at it (`game/Vendors.ts`): it stops at the first place it can. */
  hailed: boolean;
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

export function makeBrain(kind: VehicleBrain['kind'], faction: VehicleBrain['faction'] = 'civ'): VehicleBrain {
  return {
    kind, faction, edge: null, next: null, lane: 0, cruise: 1, path: [], pathI: 0, repath: 0, state: 'drive',
    crewOut: [], crewLeft: 0, deployTimer: 0, call: 0, target: 0, goalX: 0, goalY: 0, pace: 1, lineUp: false, stuck: 0, reversing: 0, waiting: 0, honk: 0, panic: 0, aside: 0, pass: 0, split: 0, blockedBy: 0, dodge: 0, dodgeTill: 0, round: null, learner: null,
  };
}

/** One fixed step of a way of moving. It changes the vehicle's transform and motion, nothing else in the world. */
type Move = (v: Vehicle, dt: number) => void;
const MOVES: Record<VehicleProfile['movement'], Move> = { road: driveRoad, bike: rideBike, flight: fly };

/**
 * Anything that is driven, ridden or flown: its state, and the timers every kind has.
 * How it moves is in `groundRide.ts` (cars, lorries, bikes) and `flight.ts` (planes).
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
  /** Crashes do it no harm until this time (`g.time`): a bumper car threw it off (`systems/Bumpers.ts`). */
  unharmedUntil = -1;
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
  /** The physics it moves by, chosen once from its profile. */
  private readonly move: Move;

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
  /** Its siren on, how long it has stood among the cars (s; `WORLD_CONFIG.ambient.siren.stuck`). */
  sirenHeld = 0;
  /** The radio station it has on (`STATIONS`, `src/data/radio.ts`), '' : off, or no radio. Its driver turns the dial (`game/CarRadio.ts`). */
  radio: string;
  hornTimer = 0;
  /** Player has driven it at least once (no longer "stolen" on entry). */
  playerOwned = false;
  parked = false;
  /** Never despawned by the ambient systems (quest vehicles). */
  persistent = false;
  /** Ids of the trailer it pulls (or the car on its bed) and of what pulls or carries it (0: none), kept by systems/Hitches.ts. */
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
    this.radio = usualStation(def.radio, id);
    this.flight = def.plane ? newFlight() : null;
    this.hose = def.hose ? newHose(def.hose) : null;
    this.move = MOVES[vehicleProfile(def).movement];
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
    this.move(this, dt);
  }
}
