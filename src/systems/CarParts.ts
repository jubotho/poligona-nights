import { M } from '../core/math';
import { CAR_PARTS } from '../data/carParts';
import type { VehicleDef } from '../data/vehicles';
import type { Vehicle } from '../entities/Vehicle';
import { hitPoint } from './Dents';

/**
 * Parts knocked off a car: which of its bumpers, lids, doors and mirrors hang loose or
 * are gone, as one number on the car (`Vehicle.parts`). Looks only, as dents are, and
 * made in the same place (`CarDamage.dent`), never in a browser running ahead of the
 * server; told with the dents, so every change takes `dentRev` on.
 */

/** A part's state in `Vehicle.parts`. */
export const PART = { whole: 0, loose: 1, gone: 2 } as const;

/** The state of part `i` (its place in `CAR_PARTS.parts`). */
export const partState = (parts: number, i: number): number => (parts >>> (i * 2)) & 3;

const owned = new WeakMap<VehicleDef, readonly number[]>();

/** The parts a vehicle of this type has (their places in `CAR_PARTS.parts`). */
export function partsOf(def: VehicleDef): readonly number[] {
  let list = owned.get(def);
  if (!list) {
    const kind = def.style.shape?.kind ?? 'box';
    // a motorbike and a bumper car have none of a car's parts
    list = def.bike || def.bumper ? [] : CAR_PARTS.parts
      .map((p, i) => ((!p.kinds || p.kinds.includes(kind)) && (!p.needs || p.needs.some((f) => def.features.includes(f))) ? i : -1))
      .filter((i) => i >= 0);
    owned.set(def, list);
  }
  return list;
}

/** Takes part `i` this much further on its way off. True when its state changed. */
function wear(v: Vehicle, i: number, by: number): boolean {
  const was = v.partWear[i] ?? 0;
  if (was >= PART.gone || !(by > 0)) return false;
  if (!v.partWear.length) v.partWear = CAR_PARTS.parts.map(() => 0);
  const now = Math.min(PART.gone, was + by);
  v.partWear[i] = now;
  const state = Math.floor(now);
  if (state === partState(v.parts, i)) return false;
  v.parts = ((v.parts & ~(3 << (i * 2))) | (state << (i * 2))) >>> 0;
  v.dentRev++;
  return true;
}

/**
 * A knock at world point (x, y) that pushes the car's metal along (nx, ny), as hard as an
 * impact of `speed` m/s: every part whose stretch of the outline it lands on is taken
 * toward loose, then gone. True when any part changed.
 */
export function knockParts(v: Vehicle, x: number, y: number, nx: number, ny: number, speed: number): boolean {
  if (!v.alive || v.wreck) return false;
  const mine = partsOf(v.def);
  if (!mine.length) return false;
  const at = hitPoint(v, x, y, nx, ny);
  if (!at) return false;
  const hl = v.halfL / M,
    hw = v.halfW / M,
    e = CAR_PARTS.edge;
  let changed = false;
  for (const i of mine) {
    const p = CAR_PARTS.parts[i]!;
    if (speed <= p.min) continue;
    const z = p.zone;
    let along: number;
    if (z.side === 'front' || z.side === 'rear') {
      if (z.side === 'front' ? at.x < hl - e : at.x > -hl + e) continue;
      along = at.y / (2 * hw);
    } else {
      if (z.side === 'right' ? at.y < hw - e : at.y > -hw + e) continue;
      along = at.x / (2 * hl);
    }
    if (along < z.from || along > z.to) continue;
    if (wear(v, i, Math.min(CAR_PARTS.maxHit, (speed - p.min) / p.span))) changed = true;
  }
  return changed;
}

/** A step of a car with parts hanging loose: at speed they work themselves off. True when one went. */
export function shakeParts(v: Vehicle, dt: number): boolean {
  if (!v.parts || v.wreck) return false;
  const speed = Math.hypot(v.vx, v.vy) / M;
  let went = false;
  for (const i of partsOf(v.def)) {
    const p = CAR_PARTS.parts[i]!;
    if (p.flies === undefined || speed < p.flies || partState(v.parts, i) !== PART.loose) continue;
    // never slower than one that was only just loose
    if (wear(v, i, dt / CAR_PARTS.flyAfter)) went = true;
  }
  return went;
}

/** A car going up throws off every part it still has. */
export function blowParts(v: Vehicle): void {
  for (const i of partsOf(v.def)) wear(v, i, PART.gone);
}

/** A repaired car has all its parts again. */
export function clearParts(v: Vehicle): void {
  v.partWear = [];
  if (!v.parts) return;
  v.parts = 0;
  v.dentRev++;
}
