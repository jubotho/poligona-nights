import { M } from '../core/math';
import { MOTORBIKES } from '../data/bikes';

/**
 * Someone thrown off a motorbike (`systems/BikeCrash.ts`): they fly on with the bike's
 * speed, land, slide along the road until they stop, lie a moment and get up, unhurt.
 * The same for a player and for a rider of the traffic; while it lasts nobody steers them.
 * Its whole state is a phase and the seconds left in it, so the shared world can tell it.
 */
export type FlingPhase = 'air' | 'slide' | 'lie' | 'up';
export const FLING_PHASES: readonly FlingPhase[] = ['air', 'slide', 'lie', 'up'];

export interface Fling {
  phase: FlingPhase;
  /** Seconds left lying or getting up (unused flying and sliding). */
  left: number;
}

/** What a body needs to be thrown: where it is, how it moves, how high its feet are. */
export interface Flingable {
  vx: number;
  vy: number;
  z: number;
  vz: number;
  fling: Fling | null;
}

const T = MOTORBIKES.throw;

/** Thrown at (vx, vy) px/s and `up` px/s, from `z` px above the road. */
export function throwBody(e: Flingable, vx: number, vy: number, up: number, z: number): void {
  e.vx = vx;
  e.vy = vy;
  e.vz = up;
  e.z = z;
  e.fling = { phase: 'air', left: 0 };
}

/** One step of a thrown body (the physics moves it along `vx` / `vy` and keeps it out of walls). */
export function stepFling(e: Flingable, dt: number): void {
  const f = e.fling;
  if (!f) return;
  if (f.phase === 'air') {
    e.z += e.vz * dt;
    e.vz -= T.gravity * M * dt;
    if (e.z > 0) return;
    e.z = 0;
    // a hard landing bounces once, low
    if (e.vz < -4 * M) {
      e.vz = -e.vz * 0.3;
      e.vx *= T.bounce;
      e.vy *= T.bounce;
      return;
    }
    e.vz = 0;
    f.phase = 'slide';
  }
  if (f.phase === 'slide') {
    const s = Math.hypot(e.vx, e.vy);
    const slower = Math.max(0, s - T.slide * M * dt);
    if (slower < 0.3 * M) {
      e.vx = e.vy = 0;
      f.phase = 'lie';
      f.left = T.lie;
      return;
    }
    e.vx *= slower / s;
    e.vy *= slower / s;
    return;
  }
  e.vx = e.vy = 0;
  f.left -= dt;
  if (f.left > 0) return;
  if (f.phase === 'lie') {
    f.phase = 'up';
    f.left = T.getUp;
  } else e.fling = null;
}

/** As the shared world tells it: the phase's number (0: not thrown) and the seconds left. */
export const flingCode = (f: Fling | null): number => (f ? FLING_PHASES.indexOf(f.phase) + 1 : 0);
export const flingOf = (code: number, left: number): Fling | null => (code > 0 && code <= FLING_PHASES.length ? { phase: FLING_PHASES[code - 1]!, left } : null);
