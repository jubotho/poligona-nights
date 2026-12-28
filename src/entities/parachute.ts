import { M } from '../core/math';
import { ON_FOOT, PARACHUTE } from '../data/onFoot';
import { AIR } from './balloon';
import type { Air } from './balloon';

/**
 * Coming down from a plane (`PARACHUTE`, `src/data/onFoot.ts`). It has no state of its own:
 * how a body falls and whether its canopy is open follow from how high its feet are, which
 * the shared world tells of every player anyway.
 */
interface Falling {
  z: number;
  vz: number;
}

/** Up in the air on a parachute (free or under the canopy) or a bubble of gum, not in a jump: the street is not theirs yet. */
export const aloft = (e: { z: number }): boolean => e.z > PARACHUTE.aloft * M;

/** The canopy is open over them. */
export const canopyOpen = (e: { z: number; air: Air }): boolean => e.air === AIR.free && aloft(e) && e.z <= PARACHUTE.opens * M;

/** How high over the ground a body is for the walls (m): what stands lower is flown over. 0 on the street. */
export const heightOver = (e: { z: number }): number => (aloft(e) ? e.z / M : 0);

/**
 * A fall held to what the air allows, after gravity pulled for the step: free it reaches
 * `fall`, under the canopy it is braked to `sink`. A jump never falls that fast, so only
 * a fall from a plane is touched.
 */
export function holdFall(e: Falling, dt: number): void {
  if (e.z <= 0) return;
  const most = -(e.z <= PARACHUTE.opens * M ? PARACHUTE.sink : PARACHUTE.fall) * M;
  if (e.vz < most) e.vz = Math.min(most, e.vz + (PARACHUTE.brake + ON_FOOT.gravity) * M * dt);
}
