import { M, angleDiff, approach, clamp, wrapAngle } from '../core/math';
import type { HoseDef } from '../data/fire';
import type { Vehicle } from './Vehicle';

/**
 * A water cannon on a vehicle's roof (`hose` in its data): where it points and how far
 * it throws, turned towards where it is aimed at its own pace. Its whole state is these
 * numbers, so the shared world tells it in the vehicle's row. What the water does is
 * `systems/Hoses.ts`; how it is drawn, `render/three/fireParts.ts` and `Water3D.ts`.
 */
export interface Hose {
  /** Spraying. */
  on: boolean;
  /** Where it points, radians off the vehicle's heading, and how far it throws (px). */
  yaw: number;
  reach: number;
  /** Where it is being turned to. */
  wantYaw: number;
  wantReach: number;
  /** `yaw` at the start of the step (the view interpolates). */
  pyaw: number;
}

export function newHose(d: HoseDef): Hose {
  const reach = d.reach * 0.6 * M;
  return { on: false, yaw: 0, reach, wantYaw: 0, wantReach: reach, pyaw: 0 };
}

/** The nozzle in the world (px). */
export function nozzle(v: Vehicle): { x: number; y: number } {
  return v.localToWorld((v.def.hose?.at ?? 0) * M, 0);
}

/** The way the water goes, in the world (radians). */
export const jetAngle = (v: Vehicle): number => v.angle + (v.hose?.yaw ?? 0);

/** Turn it towards a point in the world: its throw as far as that point, within what it can reach. */
export function aimAt(v: Vehicle, x: number, y: number): void {
  const h = v.hose,
    d = v.def.hose;
  if (!h || !d) return;
  const n = nozzle(v);
  h.wantYaw = wrapAngle(Math.atan2(y - n.y, x - n.x) - v.angle);
  h.wantReach = clamp(Math.hypot(x - n.x, y - n.y), d.near * M, d.reach * M);
}

/** One step: it turns and lifts towards where it is aimed, at its own pace. */
export function slewHose(v: Vehicle, dt: number): void {
  const h = v.hose,
    d = v.def.hose;
  if (!h || !d) return;
  const turn = angleDiff(h.yaw, h.wantYaw);
  h.yaw = wrapAngle(h.yaw + clamp(turn, -d.turn * dt, d.turn * dt));
  h.reach = approach(h.reach, h.wantReach, d.lift * M * dt);
}
