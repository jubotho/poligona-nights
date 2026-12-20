import { FROST } from '../data/frost';

/**
 * How cold a body is (a player's hero, a person on the street): a hit of frost adds cold,
 * cold slows, cold at its fullest freezes for a few seconds; then the body thaws and for
 * a moment cannot be frozen again. Nobody is hurt. Only numbers, so it is saved and told
 * as they are. Shots: `systems/Shots.ts`; the data: `src/data/frost.ts`.
 */
export interface Frost {
  /** 0..1. */
  cold: number;
  /** Seconds left frozen (0: not frozen). */
  frozen: number;
  /** Seconds left that nobody can freeze them again. */
  immune: number;
  /** Seconds since the last hit (cold drains only after a while). */
  since: number;
}

export const newFrost = (): Frost => ({ cold: 0, frozen: 0, immune: 0, since: 99 });

/** What a hit did: nothing (frozen already, or just thawed), chilled, or froze them. */
export type Chill = 'none' | 'chill' | 'froze';

/** A hit of `cold`; reaching the top freezes for `freeze` seconds. `taken`: how much of the cold gets through. */
export function chill(f: Frost, cold: number, freeze: number, taken = 1): Chill {
  if (f.frozen > 0 || f.immune > 0) return 'none';
  f.since = 0;
  f.cold = Math.min(1, f.cold + cold * taken);
  if (f.cold < 0.999) return 'chill';
  f.cold = 1;
  f.frozen = freeze;
  return 'froze';
}

/** One step: the freeze runs out, or the cold drains. True on the step they thaw out of a freeze. `warm`: how much faster than usual. */
export function stepFrost(f: Frost, dt: number, warm = 1): boolean {
  if (f.frozen > 0) {
    f.frozen -= dt * warm;
    if (f.frozen > 0) return false;
    f.frozen = 0;
    f.cold = FROST.leftCold;
    f.immune = FROST.immune;
    f.since = 0;
    return true;
  }
  f.immune = Math.max(0, f.immune - dt);
  f.since += dt;
  if (f.since > FROST.thawAfter && f.cold > 0) f.cold = Math.max(0, f.cold - FROST.thaw * warm * dt);
  return false;
}

/** How fast they may move, 0..1 of their speed (frozen: not at all). */
export const pace = (f: Frost): number => (f.frozen > 0 ? 0 : 1 - FROST.slow * f.cold);

/** Out of a freeze sooner: a press of jump or use (a frozen player). */
export function breakOut(f: Frost): boolean {
  if (f.frozen <= 0) return false;
  f.frozen = Math.max(0.001, f.frozen - FROST.breakOut);
  return true;
}

/** The whole state as one number for the line: under 1, the cold; 1 and over, frozen, with that many seconds left above 1. */
export const iceCode = (f: Frost): number => (f.frozen > 0 ? 1 + Math.round(f.frozen * 10) / 10 : Math.min(0.99, Math.round(f.cold * 100) / 100));

/** The same, coarser, for the people on the street (fewer changes, so their rows are told again less often): half seconds frozen, a tenth of cold. */
export const iceCoarse = (f: Frost): number => (f.frozen > 0 ? 1 + Math.ceil(f.frozen * 2) / 2 : Math.min(0.9, Math.round(f.cold * 10) / 10));

/** Read `iceCode` back into a body's frost (a picture of it: no `immune`, no `since`). */
export function readIce(f: Frost, code: number): void {
  if (!Number.isFinite(code)) code = 0;
  if (code >= 1) {
    f.frozen = Math.max(0.001, code - 1);
    f.cold = 1;
  } else {
    // colder than it was: a hit, so the wait before it thaws starts again (as `chill` does where the world is stepped)
    if (code > f.cold + 0.005) f.since = 0;
    f.frozen = 0;
    f.cold = Math.max(0, code);
  }
}
