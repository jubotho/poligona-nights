import { AudioSynth } from '../core/AudioSynth';

/** The one-shot sounds a game may play, by name: what a `SoundCues` records and a browser replays. */
export const CUES = [
  'explosion', 'crash', 'click', 'door', 'horn', 'pickup', 'cash', 'blip', 'uiMove', 'uiSelect',
  'pager', 'wantedUp', 'wantedClear', 'missionStart', 'chime', 'achievement', 'fail', 'whoosh', 'splat', 'freeze', 'creak', 'burst',
] as const satisfies readonly (keyof AudioSynth)[];
export type CueName = (typeof CUES)[number];
/** A sound to play: its name and its arguments (a place, a size, a pitch). */
export type Cue = [CueName, ...number[]];

const IS_CUE = new Set<string>(CUES);
export const isCue = (name: unknown): name is CueName => typeof name === 'string' && IS_CUE.has(name);

/**
 * Sound on the game server, where nobody listens: the one-shot sounds the simulation
 * plays are written down instead, and travel in the next snapshot to the browsers,
 * which play them (`playCues`). Continuous sound (engines, skids, sirens, ringing
 * phones) a browser works out from what it sees.
 */
export class SoundCues extends AudioSynth {
  private cues: Cue[] = [];

  /** The sounds since the last call. */
  take(): Cue[] {
    const out = this.cues;
    this.cues = [];
    return out;
  }

  private note(name: CueName, args: (number | undefined)[]): void {
    if (this.cues.length < 64) this.cues.push([name, ...args.map((a) => (a === undefined ? NaN : Math.round(a * 1000) / 1000))]);
  }

  override explosion(x?: number, y?: number, size = 1): void {
    this.note('explosion', [x, y, size]);
  }
  override crash(intensity: number, x?: number, y?: number): void {
    this.note('crash', [intensity, x, y]);
  }
  override click(): void {
    this.note('click', []);
  }
  override whoosh(x?: number, y?: number, kind = 0): void {
    this.note('whoosh', [x, y, kind]);
  }
  override splat(x?: number, y?: number, big = 0): void {
    this.note('splat', [x, y, big]);
  }
  override freeze(x?: number, y?: number): void {
    this.note('freeze', [x, y]);
  }
  override creak(x?: number, y?: number): void {
    this.note('creak', [x, y]);
  }
  override burst(x?: number, y?: number): void {
    this.note('burst', [x, y]);
  }
  override door(x?: number, y?: number): void {
    this.note('door', [x, y]);
  }
  override horn(x?: number, y?: number, dur = 0.6, kind = -1, pitch = 1): void {
    this.note('horn', [x, y, dur, kind, pitch]);
  }
  override pickup(): void {
    this.note('pickup', []);
  }
  override cash(): void {
    this.note('cash', []);
  }
  override blip(pitch = 1): void {
    this.note('blip', [pitch]);
  }
  override uiMove(): void {
    this.note('uiMove', []);
  }
  override uiSelect(): void {
    this.note('uiSelect', []);
  }
  override pager(): void {
    this.note('pager', []);
  }
  override wantedUp(): void {
    this.note('wantedUp', []);
  }
  override wantedClear(): void {
    this.note('wantedClear', []);
  }
  override missionStart(): void {
    this.note('missionStart', []);
  }
  override chime(): void {
    this.note('chime', []);
  }
  override achievement(): void {
    this.note('achievement', []);
  }
  override fail(): void {
    this.note('fail', []);
  }
}

/** Play in this browser the sounds the server wrote down (NaN = an argument left out). */
export function playCues(audio: AudioSynth, cues: readonly Cue[]): void {
  for (const [name, ...args] of cues) {
    if (!isCue(name)) continue;
    const a = args.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined));
    (audio[name] as (...xs: (number | undefined)[]) => void).call(audio, ...a);
  }
}
