import banks from './soundBanks.json';

/**
 * The game's recorded sounds, cut from real recordings by `npm run build-sounds` (the
 * recordings and the cuts: `scripts/sounds/sounds.json`) into `public/sounds/` and
 * `soundBanks.json`. A vehicle names its horn (`horn`); the city's sounds are named in
 * `citySounds.ts`. The browser loads a file the first time it is heard.
 */

/** A horn: one blast, played from its start for as long as the horn sounds. */
export interface HornSound {
  file: string;
  /** Seconds. */
  length: number;
}

export const HORN_SOUNDS: Record<string, HornSound> = banks.horns;

/** A long recording, played whole or looped (the city's sounds, a siren, tyres). */
export interface ClipSound extends HornSound {
  /** A loop: where it is in the file, seconds (padded on both sides, so a decoder's delay never gaps it). */
  loop?: [number, number];
}
export const CLIP_SOUNDS = banks.clips as unknown as Record<string, ClipSound>;

/** A file of separate short sounds (steps, door slams, knocks), each `[from, to]` seconds in it, played one at a time. */
export interface HitSound {
  file: string;
  hits: [number, number][];
}
export const HIT_SOUNDS = banks.hits as unknown as Record<string, HitSound>;

/** One loop of a recorded engine holding its revs: the note it holds (`hz`, in its bank's own unit). */
export interface EngineLoop {
  file: string;
  hz: number;
  /** Where the loop is in the file, seconds. */
  loop: [number, number];
}
/**
 * A recorded engine: a loop from each stretch where a real engine held its revs, lowest
 * first, played crossfaded by the revs (`core/LoopEngine.ts`). The game's lowest revs play
 * the note `idle`, its highest `top` (the highest loop sped up). A vehicle names it in
 * `recorded` on its `EngineVoice`.
 */
export interface EngineBank {
  /** The car it was recorded in (the sound lab's button). */
  name: string;
  idle: number;
  top: number;
  loops: EngineLoop[];
}
export const ENGINE_SOUNDS = banks.engines as unknown as Record<string, EngineBank>;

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
