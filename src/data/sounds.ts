import banks from './soundBanks.json';

/**
 * The game's recorded sounds, cut from real recordings by `npm run build-sounds` (the
 * recordings and the cuts: `scripts/sounds/sounds.json`) into `public/sounds/` and
 * `soundBanks.json`. A vehicle names its horn (`horn`); the browser loads a file the
 * first time it is heard.
 */

/** A horn: one blast, played from its start for as long as the horn sounds. */
export interface HornSound {
  file: string;
  /** Seconds. */
  length: number;
}

export const HORN_SOUNDS: Record<string, HornSound> = banks.horns;

/** Every horn by number: what a horn cue carries over the line to the browsers. */
export const HORN_IDS: readonly string[] = Object.keys(HORN_SOUNDS);

/** How loud the recorded sounds are mixed. */
export const SOUND_MIX = {
  horn: 0.55,
  /** How much the horn's pitch differs from car to car of one model's horn (±). */
  hornSpread: 0.035,
};

/** A car's horn as a horn cue carries it: its number in `HORN_IDS` (-1: synthesised) and its pitch, the car's own (from its id). */
export function hornOf(horn: string | undefined, carId: number): [number, number] {
  const h = (Math.imul(carId, 2654435761) >>> 0) / 4294967296;
  return [horn ? HORN_IDS.indexOf(horn) : -1, 1 + (h * 2 - 1) * SOUND_MIX.hornSpread];
}
