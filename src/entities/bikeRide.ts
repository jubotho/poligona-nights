import { M, approach, clamp, clamp01, lerp } from '../core/math';
import { MOTORBIKES } from '../data/bikes';
import type { VehicleDef } from '../data/vehicles';

/**
 * How a motorbike rides (`VehicleDef.bike`). A bike turns by leaning: the rider asks for a
 * lean, the bike gets there at its `leanRate`, never past its `lean`, and the lean and the
 * speed make the turn (tan lean = v² / (r g)): fast, a lean makes a wide sweep; slow, the
 * same lean a tight one; the turn is `MOTORBIKES.turn` times as tight as a real bike's, the
 * lean the real one. Walking pace, the bars turn the wheel as on a bicycle.
 *
 * The bike's whole state is the front wheel's angle (`Vehicle.steerAngle`), which the turn
 * the lean makes gives: the lean is worked back out of it and the speed (`bikeLean`), so a
 * snapshot that carries a car's state carries a bike's too, and a browser running ahead
 * (`net/Prediction.ts`) rides it the same. The front wheel lifting (`wheelieOf`) is likewise
 * worked out of the throttle and the speed, never kept.
 */

/** Gravity, made as much stronger as a lean turns tighter than a real bike's. */
const G = 9.81 * MOTORBIKES.turn;
/** Below this (m/s) the bars turn the wheel directly; above `LEAN_FROM` + `LEAN_RAMP` the lean alone steers. */
const LEAN_FROM = 1.5;
const LEAN_RAMP = 3.5;

/** Axle to axle (m): the turn a lean makes is worked out on it, and so is the bike's turn in `Vehicle.update`. */
export const bikeWheelbase = (d: VehicleDef): number => d.style.wheelbase ?? d.length * 0.68;
const wheelbase = bikeWheelbase;

/** The lean (radians, + to the right) that riding at `speed` (px/s) with the front wheel at `steer` makes. */
export function bikeLean(d: VehicleDef, speed: number, steer: number): number {
  const v = Math.abs(speed) / M;
  const lean = Math.atan((v * v * Math.tan(steer)) / (wheelbase(d) * G));
  const most = d.bike?.lean ?? 0.8;
  return clamp(lean, -most, most);
}

/**
 * The front wheel's angle after one step: the lean moves towards the one the rider asks
 * for (`steer` −1..1) at the bike's rate, and the wheel turns as that lean at this speed asks.
 */
export function bikeSteer(d: VehicleDef, speed: number, current: number, steer: number, dt: number): number {
  const b = d.bike!;
  const v = Math.abs(speed) / M;
  const wb = wheelbase(d);
  // too slow to lean: the bars turn the wheel, as walking a bicycle
  const direct = approach(current, clamp(steer, -1, 1) * d.steer, 3.6 * dt);
  const leaning = clamp01((v - LEAN_FROM) / LEAN_RAMP);
  if (leaning <= 0) return direct;
  const lean = approach(bikeLean(d, speed, current), clamp(steer, -1, 1) * b.lean, b.leanRate * dt);
  const ride = Math.atan((wb * G * Math.tan(lean)) / Math.max(1, v * v));
  return clamp(lerp(direct, ride, leaning), -d.steer, d.steer);
}

/**
 * How far the front wheel is up (0 on the road .. 1 at the balance point): under hard
 * throttle in the low gears, never past the speed the pull fades at; braking hard lifts
 * the back a little instead (negative).
 */
export function wheelieOf(d: VehicleDef, throttle: number, speed: number, braking: boolean): number {
  const b = d.bike;
  if (!b) return 0;
  const v = speed / M;
  if (braking && v > 6) return -0.25 * clamp01((v - 6) / 14) * (b.kind === 'scooter' ? 0.3 : 1);
  if (throttle <= 0.5 || b.wheelie <= 0) return 0;
  const top = d.maxSpeed * 0.42;
  return b.wheelie * clamp01((throttle - 0.5) * 2) * clamp01((v - 0.5) / 2.5) * clamp01((top - v) / (top * 0.45));
}

/** A front wheel in the air pulls less (the bike is at its balance point): the share of the pull it keeps. */
export const wheeliePull = (lift: number): number => 1 - 0.3 * clamp01(lift);
