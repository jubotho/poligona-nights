import { M, clamp } from '../core/math';
import { BALLOON, ON_FOOT } from '../data/onFoot';

/**
 * What keeps a body on foot up in the air: nothing of its own (a jump; from higher up, the
 * parachute), a bubble of gum, the same bubble about to burst, or what is left of one that
 * burst. A number, as the shared world tells it.
 */
export const AIR = { free: 0, gum: 1, strain: 2, burst: 3 } as const;
export type Air = (typeof AIR)[keyof typeof AIR];

/** Read an `Air` that came over the line. */
export const airOf = (code: number | undefined): Air => (code === 1 || code === 2 || code === 3 ? code : 0);

interface Floating {
  z: number;
  vz: number;
  air: Air;
}

/** In the air under a bubble of gum. */
export const floats = (e: { air: Air }): boolean => e.air === AIR.gum || e.air === AIR.strain;

/**
 * One step of the climb and the fall of a body on a bubble (`BALLOON`), gravity and all: up at
 * `lift` m/s while `rise` is held, slower under the ceiling, else down at `sink` m/s, faster
 * the higher it is. After the burst it falls, and what is left of the gum brakes it near the
 * ground. Returns whether it came down hard enough to tumble (unhurt).
 */
export function stepBalloon(e: Floating, dt: number, rise: boolean, lift: number, sink: number): boolean {
  e.z += e.vz * dt;
  e.vz -= ON_FOOT.gravity * M * dt;
  const h = Math.max(0, e.z / M);
  if (floats(e)) {
    const want = (rise ? lift * clamp((BALLOON.ceiling - h) / BALLOON.ease, 0, 1) : -sink * (1 + h / BALLOON.quicker)) * M;
    if (e.vz < want) e.vz = Math.min(want, e.vz + (BALLOON.pull + ON_FOOT.gravity) * M * dt);
  } else e.vz = Math.max(e.vz, -(BALLOON.land + h * BALLOON.brake) * M);
  if (e.z > 0) return false;
  const hard = e.air === AIR.burst && e.vz <= -BALLOON.tumble * M;
  e.z = e.vz = 0;
  e.air = AIR.free;
  return hard;
}
