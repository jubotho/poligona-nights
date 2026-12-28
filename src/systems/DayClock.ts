import { LOOK } from '../data/look';
import { DAY_CYCLE, PHASES, SKY } from '../data/timeOfDay';
import type { PhaseDef, PhaseId, SkyKey } from '../data/timeOfDay';

/** An sRGB colour, 0–1 a channel. */
export type Rgb = [number, number, number];

/** The sky and light of one moment: `SKY`'s keyframes blended at the hour. */
export interface SkyState {
  zenith: Rgb;
  horizon: Rgb;
  glow: Rgb;
  glowSize: number;
  sun: Rgb;
  sunLight: number;
  ambient: Rgb;
  ambientLight: number;
  city: Rgb;
  cloud: Rgb;
  cloudShade: Rgb;
  stars: number;
  lights: number;
  traffic: number;
  shade: number;
  warm: number;
  punch: number;
  /** 0–1: how much of the night's look the moment takes (`LOOK.night`): none by day, at sunrise and at sunset. */
  night: number;
}

const COLOURS = ['zenith', 'horizon', 'glow', 'sun', 'ambient', 'city', 'cloud', 'cloudShade'] as const;
const NUMBERS = ['glowSize', 'sunLight', 'ambientLight', 'stars', 'lights', 'traffic', 'shade', 'warm', 'punch'] as const;

const hexRgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** The keyframes, sorted by hour, their colours parsed once. */
const KEYS = [...SKY]
  .sort((a, b) => a.hour - b.hour)
  .map((k: SkyKey) => ({ hour: k.hour, n: k, c: Object.fromEntries(COLOURS.map((name) => [name, hexRgb(k[name])])) as Record<(typeof COLOURS)[number], Rgb> }));

const wrap24 = (h: number): number => ((h % 24) + 24) % 24;
const DAY_SPAN = DAY_CYCLE.sunset - DAY_CYCLE.sunrise;

export function newSky(): SkyState {
  const s = {} as SkyState;
  for (const c of COLOURS) s[c] = [0, 0, 0];
  for (const n of NUMBERS) s[n] = 0;
  s.night = 0;
  return skyAt(DAY_CYCLE.startHour, s);
}

/** `SKY` blended at `hour` (round the clock: after the last keyframe comes the first). */
export function skyAt(hour: number, out: SkyState): SkyState {
  const h = wrap24(hour);
  let i = KEYS.length - 1;
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k]!.hour <= h) i = k;
  const a = KEYS[i]!,
    b = KEYS[(i + 1) % KEYS.length]!;
  const span = wrap24(b.hour - a.hour) || 24;
  const t = wrap24(h - a.hour) / span;
  // eased, so a keyframe is a moment the sky lingers in rather than a corner it turns
  const e = t * t * (3 - 2 * t);
  for (const c of COLOURS) {
    const o = out[c],
      ca = a.c[c],
      cb = b.c[c];
    for (let j = 0; j < 3; j++) o[j] = ca[j]! + (cb[j]! - ca[j]!) * e;
  }
  for (const n of NUMBERS) out[n] = a.n[n] + (b.n[n] - a.n[n]) * e;
  const N = LOOK.night;
  out.night = out.lights * Math.min(1, Math.max(0, (out.stars - N.from) / (N.full - N.from)));
  return out;
}

/**
 * Where the sun is at `hour`: a unit vector in the scene's frame (X east, Y up, Z
 * south). It rises in the east at `sunrise`, stands in the south at noon at
 * `noonElevation` and sets in the west; by night it is under the ground (the moon is
 * the opposite point).
 */
export function sunDirection(hour: number): { x: number; y: number; z: number } {
  const h = wrap24(hour - DAY_CYCLE.sunrise);
  const theta = h < DAY_SPAN ? (h / DAY_SPAN) * Math.PI : Math.PI + ((h - DAY_SPAN) / (24 - DAY_SPAN)) * Math.PI;
  const e = (DAY_CYCLE.noonElevation * Math.PI) / 180;
  const s = Math.sin(theta);
  return { x: Math.cos(theta), y: s * Math.sin(e), z: s * Math.cos(e) };
}

/** The sun is up at `hour` (between `DAY_CYCLE.sunrise` and `sunset`). */
export const sunUp = (hour: number): boolean => wrap24(hour - DAY_CYCLE.sunrise) < DAY_SPAN;

/** Game hours that pass in one real second at `hour` (the day and the night each last their own length). */
export function hoursPerSecond(hour: number): number {
  const day = sunUp(hour);
  return day ? DAY_SPAN / DAY_CYCLE.dayLength : (24 - DAY_SPAN) / DAY_CYCLE.nightLength;
}

/** The part of the day `hour` falls in. */
export function phaseAt(hour: number): PhaseDef {
  const h = wrap24(hour);
  const sorted = [...PHASES].sort((a, b) => a.from - b.from);
  let p = sorted[sorted.length - 1]!;
  for (const q of sorted) if (q.from <= h) p = q;
  return p;
}

/** '18:05'. */
export function clockLabel(hour: number): string {
  const m = Math.floor(wrap24(hour) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * The clock of the district, advanced in `Game.step`: the hour (the whole of its
 * state: it is what a save or, later, a network snapshot carries) and what the
 * simulation reads from it (street lights, traffic, the part of the day).
 */
export class DayClock {
  hour = DAY_CYCLE.startHour;
  /** Midnights passed since the game began (which nights have a comet follows from it). */
  day = 0;
  phase: PhaseDef;
  /** 0–1: street lights, headlights. */
  lights = 0;
  /** Share of the traffic that is out, in steps of 5 % (traffic is measured again when it changes). */
  traffic = 1;
  private readonly sky = newSky();

  constructor(
    /** Called when the part of the day changes (sunrise, day, sunset, night). */
    private readonly onPhase: (p: PhaseDef) => void,
  ) {
    this.phase = phaseAt(this.hour);
    this.set(this.hour, true);
  }

  update(dt: number): void {
    this.set(this.hour + dt * hoursPerSecond(this.hour));
  }

  /** Set the hour (0–24); `quiet` = without telling anyone the part of the day changed. */
  set(hour: number, quiet = false): void {
    const h = wrap24(hour);
    // forward past midnight (the clock only runs forward; T only skips ahead)
    if (!quiet && h < this.hour) this.day++;
    this.hour = h;
    skyAt(this.hour, this.sky);
    this.lights = this.sky.lights;
    this.traffic = Math.round(this.sky.traffic * 20) / 20;
    const p = phaseAt(this.hour);
    if (p === this.phase) return;
    this.phase = p;
    if (!quiet) this.onPhase(p);
  }

  /** Straight to the start of a part of the day. */
  jumpTo(id: PhaseId): void {
    const p = PHASES.find((q) => q.id === id);
    if (p) this.set(p.from + 1e-3);
  }

  /** Straight to the start of the next part of the day (the `T` key). */
  next(): void {
    const sorted = [...PHASES].sort((a, b) => a.from - b.from);
    const i = sorted.indexOf(this.phase);
    this.jumpTo(sorted[(i + 1) % sorted.length]!.id);
  }

  /** Where the sun is now (see `sunDirection`). */
  get sun(): { x: number; y: number; z: number } {
    return sunDirection(this.hour);
  }

  /** The moment of the week, for real places' hours: a game begins on a Monday. */
  get weekTime(): { day: number; minute: number } {
    return { day: this.day % 7, minute: Math.floor(this.hour * 60) };
  }

  get label(): string {
    return clockLabel(this.hour);
  }
}
