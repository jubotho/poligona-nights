import { M } from '../core/math';
import type { Vehicle } from '../entities/Vehicle';

/**
 * How a bumper car (`VehicleDef.bumper`) meets another vehicle: it hardly feels the knock,
 * the other is thrown off. Worked out from the two alone, in `PhysicsSystem.vehicleVsVehicle`,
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

/** How much of a knock's shake those in it feel. */
export const shakeOf = (v: Vehicle): number => rubber(v)?.shake ?? 1;
