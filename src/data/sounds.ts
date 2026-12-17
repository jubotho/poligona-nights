import banks from './soundBanks.json';

/**
 * The game's recorded sounds: real horns and real engines, cut from recordings by
 * `npm run build-sounds` (the recordings and the cuts: `scripts/sounds/sounds.json`)
 * into `public/sounds/` and `soundBanks.json`. A vehicle names its horn (`horn`) and its
 * engine (`engine.sound`); the browser loads a file the first time it is heard.
 */

/** A horn: one blast, played from its start for as long as the horn sounds. */
export interface HornSound {
  file: string;
  /** Seconds. */
  length: number;
}

/**
 * An engine bank: one file holding a stretch of the engine idling, its pulls under load
 * and its coasts off the throttle. A pull or coast is `[start, end, hzStart, hzEnd]`:
 * where it is in the file (seconds) and the engine's pitch at its ends (the unit is the
 * bank's own; only ratios matter).
 */
export interface EngineBank {
  file: string;
  idle: [number, number];
  on: [number, number, number, number][];
  off: [number, number, number, number][];
  /** How far above its highest pull the bank may be pitched at the top of the revs. */
  top: number;
}

export const HORN_SOUNDS: Record<string, HornSound> = banks.horns;
export const ENGINE_BANKS = banks.engines as unknown as Record<string, EngineBank>;

/** Every horn by number: what a horn cue carries over the line to the browsers. */
export const HORN_IDS: readonly string[] = Object.keys(HORN_SOUNDS);

/** How the recorded sounds are mixed and cut into grains (`core/RecordedEngine.ts`). */
export const SOUND_MIX = {
  horn: 0.55,
  engine: 0.42,
  /** A grain of an engine pull, seconds (two overlap at any time). */
  grain: 0.09,
  /** A grain of idling: longer, the slow beat of a big engine at rest. */
  idleGrain: 0.16,
  /** How much the horn's pitch differs from car to car of one model's horn (±). */
  hornSpread: 0.035,
};

/** A car's horn as a horn cue carries it: its number in `HORN_IDS` (-1: synthesised) and its pitch, the car's own (from its id). */
export function hornOf(horn: string | undefined, carId: number): [number, number] {
  const h = (Math.imul(carId, 2654435761) >>> 0) / 4294967296;
  return [horn ? HORN_IDS.indexOf(horn) : -1, 1 + (h * 2 - 1) * SOUND_MIX.hornSpread];
}
