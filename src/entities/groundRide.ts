import { M, approach, clamp, clamp01, damp } from '../core/math';
import { MOTORBIKES } from '../data/bikes';
import { ICE } from '../data/frost';
import type { VehicleDef } from '../data/vehicles';
import { bikeSteer, bikeWheelbase, wheelieOf, wheeliePull } from './bikeRide';
import { driftBlend, driftStep, helperSteer } from './driftModel';
import type { Vehicle } from './Vehicle';

/**
 * How a vehicle moves on its wheels, in one fixed step: throttle and brake along the
 * heading, limited lateral grip (so it slides and drifts when asked for more than the tyres
 * give), bicycle-model steering, plus a free "spin" term fed by collision impulses.
 * Cars and lorries (`driveRoad`) and motorbikes (`rideBike`) share all of it but their `Handling`.
 */
interface Handling {
  /** The share of its pull it keeps at this throttle and forward speed (px/s). */
  pull(d: VehicleDef, throttle: number, vf: number): number;
  /** The front wheel's angle after one step. `dead`: a wreck or on fire. */
  steer(d: VehicleDef, vf: number, current: number, want: number, dead: boolean, dt: number): number;
  /** Axle to axle, as its steering reads it (px). */
  wheelbase(d: VehicleDef): number;
}

/** A car's steering lock (radians) at a speed (px/s): it shrinks the faster it goes. Not a bike's (`bikeSteer`). */
export const steerLock = (d: VehicleDef, speed: number): number => d.steer / (1 + Math.pow(Math.abs(speed) / (9 * M), 1.5));
/** A car's wheelbase as its steering reads it (px). */
const carWheelbase = (d: VehicleDef): number => d.length * M * 0.6;

const ROAD: Handling = {
  pull: () => 1,
  steer: (d, vf, current, want, _dead, dt) => approach(current, clamp(want, -1, 1) * steerLock(d, vf), 3.6 * dt),
  wheelbase: carWheelbase,
};

/** A bike leans into the turn, and the lean makes it (`bikeRide.ts`). */
const BIKE: Handling = {
  // the front wheel up in the air: it pulls a little less at the balance point
  pull: (d, throttle, vf) => wheeliePull(wheelieOf(d, throttle, vf, false)),
  steer: (d, vf, current, want, dead, dt) => bikeSteer(d, vf, current, dead ? 0 : want, dt),
  wheelbase: (d) => bikeWheelbase(d) * M,
};

/** One fixed step of a car, van, lorry or trailer. */
export const driveRoad = (v: Vehicle, dt: number): void => rollOnWheels(v, dt, ROAD);
/** One fixed step of a motorbike. */
export const rideBike = (v: Vehicle, dt: number): void => rollOnWheels(v, dt, BIKE);

/** The engine's revs (0.18 idle .. about 1) and gear at a speed (px/s) and throttle: a pretend gearbox, for the sound. */
export function engineRevs(d: VehicleDef, speed: number, throttle: number): { rpm: number; gear: number } {
  const r = clamp01(Math.abs(speed) / (d.maxSpeed * M));
  const gears = d.engine.gears ?? 4;
  const gear = Math.min(gears - 1, Math.floor(r * gears));
  return { rpm: 0.18 + (r * gears - gear) * 0.5 + r * 0.32 + Math.abs(throttle) * 0.08, gear };
}

/** The fastest a car may go (px/s) and still turn a circle of `radius` (px) on its lock; 0 when not even at a crawl. */
export function turnSpeed(d: VehicleDef, radius: number): number {
  const need = Math.atan(carWheelbase(d) / Math.max(radius, 1));
  if (need >= d.steer) return 0;
  return 9 * M * Math.pow(d.steer / need - 1, 2 / 3);
}

function rollOnWheels(v: Vehicle, dt: number, handling: Handling): void {
  const d = v.def;
  const cos = Math.cos(v.angle),
    sin = Math.sin(v.angle);
  let vf = v.vx * cos + v.vy * sin;
  let vl = -v.vx * sin + v.vy * cos;
  const inp = v.input;
  const dead = v.wreck || v.onFire;
  const engineHealth = v.healthFrac < 0.3 ? 0.78 : 1;
  const maxV = d.maxSpeed * M * engineHealth * (v.surface < 1 ? 0.72 : 1);
  const throttle = dead ? 0 : clamp(inp.throttle, -1, 1);
  // on ice the tyres hold little: the engine spins them, the brakes lock them, the car slides on
  const ice = v.ice;
  const pull = 1 - (1 - ICE.pull) * ice,
    brakes = 1 - (1 - ICE.brake) * ice;
  const accel = d.accel * M * engineHealth * pull * handling.pull(d, throttle, vf);
  const parkedBrake = v.driver === 'none';
  const vf0 = vf;

  v.braking = false;
  v.reversing = false;
  if (throttle > 0) {
    if (vf < -0.4 * M) {
      vf = approach(vf, 0, d.brake * M * brakes * dt);
      v.braking = true;
    } else if (vf < maxV) {
      const r = clamp01(vf / maxV);
      vf += accel * throttle * (1 - r * r * r) * dt;
    }
  } else if (throttle < 0) {
    if (vf > 0.5 * M) {
      vf = approach(vf, 0, d.brake * M * brakes * -throttle * dt);
      v.braking = true;
    } else {
      v.reversing = true;
      // reverse pulls nearly as hard as first gear, easing off near its top speed
      const r = clamp01(-vf / (d.reverseSpeed * M));
      if (r < 1) vf += accel * 0.9 * throttle * (1 - r * r) * dt;
    }
  }
  if (inp.brake > 0 && !dead) {
    vf = approach(vf, 0, d.brake * M * brakes * inp.brake * dt);
    v.braking = Math.abs(vf) > 0.3 * M || inp.brake > 0.5;
  }
  // rolling resistance, engine braking and rough ground
  // a bike down on its side scrapes to a stop
  const coast = v.fallen ? MOTORBIKES.throw.bikeSlide : (throttle === 0 ? 1.9 : 0.35) + (v.surface < 1 ? 1.6 : 0) + (parkedBrake || dead ? 7 : 0);
  vf = approach(vf, 0, coast * M * (1 - (1 - ICE.coast) * ice) * dt);
  vf -= vf * 0.05 * dt;
  if (vf > maxV) vf = approach(vf, maxV, 6 * M * dt);

  const handbrake = inp.handbrake && !parkedBrake;
  const dr = dead || d.bike ? undefined : d.drift;
  if (handbrake && !dr) vf = approach(vf, 0, 5.5 * M * brakes * dt);
  // a car built to drift works out its tyres (`driftModel.ts`) once it moves fast enough
  const w = dr ? driftBlend(vf) : 0;

  // lateral grip is finite: ask for more and the tyres let go
  v.slip = vl;
  const vlIn = vl;
  const grip = (handbrake ? d.driftGrip : d.grip) * M * (v.surface < 1 ? 0.7 : 1) * (1 - (1 - ICE.grip) * ice);
  vl = approach(vl, 0, grip * dt);

  const absVf = Math.abs(vf);
  const slideMs = Math.abs(v.slip) / M;
  let skid = clamp01((slideMs - 1.7) / 4.5);
  if (handbrake && absVf > 3.5 * M) skid = Math.max(skid, 0.75);
  if (v.braking && absVf > 13 * M && (inp.brake > 0.9 || throttle < -0.9)) skid = Math.max(skid, 0.35);

  if (dr) {
    // its wheels steer as the driver turns them, plus the counter-steer the wheels find themselves
    const lock = dr.lock / (1 + Math.pow(absVf / (14 * M), 1.5));
    const want = clamp(clamp(inp.steer, -1, 1) * lock + helperSteer(dr, vf, vlIn), -dr.lock, dr.lock);
    v.steerAngle = approach(v.steerAngle, want, dr.rate * dt);
  } else v.steerAngle = handling.steer(d, vf, v.steerAngle, inp.steer, dead, dt);
  const steerOmega = (vf * Math.tan(v.steerAngle)) / handling.wheelbase(d);
  if (dr && w > 0) {
    // the yaw rate is a state of its own (`spin`): knocks add to it, the tyres turn it
    const st = driftStep(d, dr, { vf, vl: vlIn, r: v.spin, spinning: 0 }, (vf - vf0) / dt / M, v.steerAngle, handbrake, throttle, dt);
    const kinSpin = clamp(damp(v.spin, 0, 3.2, dt), -7, 7);
    vl = vl + (st.vl - vl) * w;
    vf = vf + (st.vf - vf) * w;
    v.spin = (steerOmega + kinSpin) * (1 - w) + st.r * w;
    v.omega = v.spin;
    if (st.spinning > 1 && throttle > 0.3 && absVf > 2 * M) skid = Math.max(skid, 0.55);
  } else {
    v.spin = clamp(damp(v.spin, 0, 3.2, dt), -7, 7);
    v.omega = steerOmega + v.spin;
  }
  v.skid = v.surface < 1 ? skid * 0.5 : skid;

  v.vx = cos * vf - sin * vl;
  v.vy = sin * vf + cos * vl;
  v.angle += v.omega * dt;
  v.x += v.vx * dt;
  v.y += v.vy * dt;
  v.speed = vf;

  // pseudo gearbox for the engine note
  const revs = engineRevs(d, absVf, throttle);
  v.gear = revs.gear;
  v.rpm = damp(v.rpm, dead ? 0 : revs.rpm, 9, dt);
}
