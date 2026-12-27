import { M, clamp, hash32 } from '../core/math';
import type { Vehicle } from '../entities/Vehicle';

/**
 * How a bumper car (`VehicleDef.bumper`) meets another vehicle: it hardly feels the knock,
 * the other is thrown off, unharmed, whichever way chance has it. Worked out from the two alone, in `PhysicsSystem.vehicleVsVehicle`,
 * so the server and a browser running ahead of it throw a car the same way.
 */

/** A burnt-out bumper car is a wreck like any other. */
const rubber = (v: Vehicle): Vehicle['def']['bumper'] => (v.wreck ? undefined : v.def.bumper);

/** What `v` counts as in a knock with one that counts as `other` kg (`own`: its usual weight). Two bumper cars meet as equals do. */
export function bumpWeight(v: Vehicle, own: number, o: Vehicle, other: number): number {
  const b = rubber(v);
  if (!b || rubber(o)) return own;
  const felt = Math.min(b.mostFelt, b.feels * Math.max(1, Math.sqrt(other / b.against)));
  return (other * (1 - felt)) / felt;
}

/** How fast (px/s) two that met at `impact` px/s part: `plain` of it, more off a rubber ring. */
export function partingSpeed(a: Vehicle, b: Vehicle, impact: number, plain: number): number {
  let speed = plain * impact;
  for (const r of [rubber(a), rubber(b)]) if (r) speed = Math.max(speed, Math.min(r.most * M, r.bounce * impact));
  return speed;
}

/** Metres a car must have moved for chance to throw it another way. */
const SPOT = 2 * M;

/**
 * Turns what a bumper car's knock gave `v` (its velocity was `vx`, `vy` before it) to a chance side,
 * and sets it spinning. Chance is the two cars and where `v` stood, never `g.rng`: a browser running
 * ahead must throw it the same way as the server, and play it again the same.
 */
export function throwAstray(by: Vehicle, v: Vehicle, vx: number, vy: number, x: number, y: number, impact: number): void {
  const b = rubber(by);
  if (!b || rubber(v)) return;
  const h = hash32(hash32(hash32(v.id) ^ Math.round(x / SPOT)) ^ (Math.round(y / SPOT) * 7919) ^ by.id);
  const side = ((h & 0xffff) / 0xffff) * 2 - 1,
    turn = ((h >>> 16) / 0xffff) * 2 - 1;
  const c = Math.cos(side * b.astray),
    s = Math.sin(side * b.astray);
  const dx = v.vx - vx,
    dy = v.vy - vy;
  v.vx = vx + dx * c - dy * s;
  v.vy = vy + dx * s + dy * c;
  v.spin = clamp(v.spin + turn * b.spin * Math.min(1, impact / (8 * M)), -7, 7);
}

/**
 * Whether a knock between the two harms no car: a bumper car is in it, or one it threw off a moment
 * ago (`Vehicle.unharmedUntil`), and then whoever that one runs into is spared as long as it is.
 * Only where the game decides (`time`: its clock).
 */
export function spares(a: Vehicle, b: Vehicle, time: number): boolean {
  const r = rubber(a) ?? rubber(b);
  const until = r ? time + r.unharmed : Math.max(a.unharmedUntil, b.unharmedUntil);
  if (until <= time) return false;
  a.unharmedUntil = Math.max(a.unharmedUntil, until);
  b.unharmedUntil = Math.max(b.unharmedUntil, until);
  return true;
}

/** `v` is not to be harmed by a crash now. A bumper car always is, a little (`harm`). */
export const spared = (v: Vehicle, time: number): boolean => !v.def.bumper && v.unharmedUntil > time;

/** No metal is torn in a knock with a bumper car: nothing flies off. */
export const softKnock = (a: Vehicle, b: Vehicle | null): boolean => !!rubber(a) || (!!b && !!rubber(b));

/** How much of a knock's shake those in it feel. */
export const shakeOf = (v: Vehicle): number => rubber(v)?.shake ?? 1;
