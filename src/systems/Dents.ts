import { M, TAU, clamp } from '../core/math';
import { DENTS } from '../data/dents';
import type { DentKind } from '../data/dents';
import type { VehicleDef } from '../data/vehicles';
import type { Dent, Vehicle } from '../entities/Vehicle';

/**
 * Dents: where a car was hit, as plain numbers on the car (`Vehicle.dents`). Looks only:
 * nothing here touches how a car moves or its health. Made by the game where a crash's
 * damage is worked out (`CarDamage.dent`), never in a browser running ahead of the server
 * (`PhysicsSystem.predictGroup` makes none), so in the shared world they come only from
 * the server's snapshots. Values sit on the grid the line carries (`net/dentRow.ts`).
 */

/** The bowl's radius (m) of a dent this deep. */
export const dentRadius = (depth: number): number => DENTS.radius.base + DENTS.radius.perDepth * depth;

/** How a vehicle's body dents (`DENTS.kinds`, by its body's kind). */
export function dentKind(def: VehicleDef): DentKind {
  const kind = def.style.shape?.kind;
  return (kind && DENTS.kinds[kind]) || DENTS.kinds.default;
}

const cm = (m: number): number => Math.round(m * 100) / 100;
const mm = (m: number): number => Math.round(m * 1000) / 1000;
/** An angle as a whole number of 256ths of a turn, 0..255. */
export const turn256 = (a: number): number => (((Math.round((a / TAU) * 256) % 256) + 256) % 256);
const onGrid = (a: number): number => (turn256(a) * TAU) / 256;

/** Where a knock met a car, in its own frame (m: x forward, y to the right): the point on its outline, and the push (a unit vector). */
export interface HitPoint {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * Where on the car's outline a knock at world point (x, y) came in, pushing its metal
 * along (nx, ny) (a unit vector in the world): back against the push to the edge of its box.
 */
export function hitPoint(v: Vehicle, x: number, y: number, nx: number, ny: number): HitPoint | null {
  // into the car's own frame, in metres: x forward, y to the right
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  const wx = x - v.x,
    wy = y - v.y;
  const ux = nx * c + ny * s,
    uy = -nx * s + ny * c;
  const len = Math.hypot(ux, uy);
  if (len < 1e-6) return null;
  const dx = ux / len,
    dy = uy / len;
  const hl = v.halfL / M,
    hw = v.halfW / M;
  let px = clamp((wx * c + wy * s) / M, -hl, hl),
    py = clamp((-wx * s + wy * c) / M, -hw, hw);
  let t = Infinity;
  if (dx < -1e-6) t = Math.min(t, (hl - px) / -dx);
  else if (dx > 1e-6) t = Math.min(t, (px + hl) / dx);
  if (dy < -1e-6) t = Math.min(t, (hw - py) / -dy);
  else if (dy > 1e-6) t = Math.min(t, (py + hw) / dy);
  if (Number.isFinite(t)) {
    px -= dx * t;
    py -= dy * t;
  }
  return { x: px, y: py, dx, dy };
}

/**
 * A knock at world point (x, y) that pushes the car's metal along (nx, ny) (a unit vector
 * in the world), as hard as an impact of `speed` m/s. Too weak a knock leaves nothing.
 */
export function hitDent(v: Vehicle, x: number, y: number, nx: number, ny: number, speed: number): Dent | null {
  if (!v.alive || v.wreck) return null;
  const kind = dentKind(v.def);
  const depth = Math.min(DENTS.maxHit, (speed - DENTS.threshold) * DENTS.scale) * kind.give;
  if (!(depth >= DENTS.minDepth)) return null;
  const at = hitPoint(v, x, y, nx, ny);
  if (!at) return null;
  return addDent(v, { x: at.x, y: at.y, z: kind.height, a: Math.atan2(at.dy, at.dx), depth });
}

/**
 * Adds a dent to the car (in its own frame), or deepens the one it falls on. A car keeps
 * `DENTS.perCar` of them: the one just made and the deepest of the rest. Returns the dent
 * made or deepened.
 */
export function addDent(v: Vehicle, hit: Dent): Dent {
  const d: Dent = { x: cm(hit.x), y: cm(hit.y), z: cm(hit.z), a: onGrid(hit.a), depth: mm(Math.min(hit.depth, DENTS.maxDepth)) };
  let near: Dent | null = null,
    best = Infinity;
  for (const o of v.dents) {
    const r = Math.hypot(o.x - d.x, o.y - d.y, o.z - d.z);
    if (r < DENTS.merge * dentRadius(o.depth) && r < best) {
      best = r;
      near = o;
    }
  }
  let made = d;
  const was = near && { ...near };
  if (near) {
    // the centre moves a little toward the new hit, the push turns by the depths of the two
    const w = (d.depth / (near.depth + d.depth)) * 0.5;
    const ax = Math.cos(near.a) * near.depth + Math.cos(d.a) * d.depth,
      ay = Math.sin(near.a) * near.depth + Math.sin(d.a) * d.depth;
    near.x = cm(near.x + (d.x - near.x) * w);
    near.y = cm(near.y + (d.y - near.y) * w);
    near.z = cm(near.z + (d.z - near.z) * w);
    near.a = onGrid(Math.atan2(ay, ax));
    near.depth = mm(Math.min(DENTS.maxDepth, Math.max(near.depth, d.depth) + DENTS.deepen * Math.min(near.depth, d.depth)));
    made = near;
    // a dent as deep as it gets, hit again where it is: nothing changed, nothing to tell
    if (was && was.x === near.x && was.y === near.y && was.z === near.z && was.a === near.a && was.depth === near.depth) return near;
  } else v.dents.push(d);
  while (v.dents.length > DENTS.perCar) {
    // the shallowest of the rest goes (of two as shallow, the older)
    let k = -1;
    for (let i = 0; i < v.dents.length; i++) {
      const o = v.dents[i]!;
      if (o !== made && (k < 0 || o.depth < v.dents[k]!.depth)) k = i;
    }
    v.dents.splice(k, 1);
  }
  v.dentRev++;
  return made;
}

/** A repaired car's body is as new. */
export function clearDents(v: Vehicle): void {
  if (!v.dents.length) return;
  v.dents = [];
  v.dentRev++;
}
