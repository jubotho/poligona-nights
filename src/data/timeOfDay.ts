/**
 * THE DAY — a clock that runs on its own: the day (sunrise to sunset) lasts
 * `dayLength` real seconds and the night `nightLength` (owner, 2026-12-17: a longer day
 * and a short night, nine minutes and a minute and forty seconds; 2026-12-18: the sun sets
 * at ten, dusk at half past). The sky, the light on the city, street lights and traffic follow
 * the hour through `SKY`, keyframes the renderer blends; `PHASES` name the parts of
 * the day (HUD, the `T` key, the `setTime` verb) and set the HUD clock's colour.
 * A new mood is a keyframe, a new part of the day a phase: no engine code.
 */
export const DAY_CYCLE = {
  /** Game hours (0–24) the sun rises and sets. */
  sunrise: 6,
  sunset: 22,
  /** Real seconds from sunrise to sunset, and from sunset to sunrise. */
  dayLength: 540,
  nightLength: 100,
  /** A new world starts in the morning (owner, 2026-12-18): the first sunset comes after some six minutes. */
  startHour: 10,
  /** How high the sun climbs at noon, degrees (Sofia, 42.7° N: about 47° at the equinox). */
  noonElevation: 52,
  /** Share of the sky the clouds cover (0–1) and how fast they drift (metres a second, high up). */
  clouds: { cover: 0.42, wind: [9, 3] as [number, number] },
  /**
   * The night sky, larger and brighter than life on purpose (owner, 2026-12-15): `size`
   * and `brightness` multiply the stars; `density` is the share of the sky's cells that
   * hold one. `colors` tint them (sRGB).
   */
  stars: { density: 0.045, size: 2.4, brightness: 2.6, colors: ['#ffffff', '#cfe0ff', '#fff1c9', '#ffd2e6', '#c9fff3'] },
  /** A shooting star about every `every` seconds of night (never on a schedule), each lasting `duration` seconds. */
  shootingStars: { every: 45, duration: [0.7, 1.4] as [number, number] },
  /** On this share of nights a comet hangs in the sky, its tail away from the sun. */
  comet: { chance: 0.35, tail: 0.5 },
};

/** Colours are sRGB hex. */
export interface SkyKey {
  hour: number;
  /** The sky straight up and at the horizon. */
  zenith: string;
  horizon: string;
  /** The sky round the sun, and how far round the horizon that glow reaches (0–1). */
  glow: string;
  glowSize: number;
  /** The sun's disc and its light (by night: the moon's light), and how strong that light is. */
  sun: string;
  sunLight: number;
  /** Light from the whole sky on people and cars, and how strong. */
  ambient: string;
  ambientLight: number;
  /** Google's photographed city is multiplied by this: warm at sunset, blue at night. */
  city: string;
  /** Clouds on their lit side and in their shade. */
  cloud: string;
  cloudShade: string;
  /** 0–1: stars, street and car lights. */
  stars: number;
  lights: number;
  /** Share of the afternoon's moving traffic that is out (1 = all of `WORLD_CONFIG.ambient.traffic`). */
  traffic: number;
  /**
   * The night's look (`LOOK`, `src/data/look.ts`), each 0–1: how far the city's dark parts
   * lean to the violet (`shade`) and its lit parts to the amber (`warm`), and how much harder
   * lights and darks stand apart (`punch`). All at nothing: the city as it was photographed.
   */
  shade: number;
  warm: number;
  punch: number;
}

/** The city as photographed: the day, the sunrise and the sunset are left as they are (owner, 2026-12-28). */
const PLAIN = { shade: 0, warm: 0, punch: 0 };

// a bright, moonlit night: the city stays easy to see, the street lamps make it warm
const NIGHT: Omit<SkyKey, 'hour'> = {
  zenith: '#060a1e', horizon: '#26305e', glow: '#3a3466', glowSize: 0.2,
  sun: '#a9bbff', sunLight: 0.6, ambient: '#6a7ab8', ambientLight: 0.85,
  city: '#5a6aa0', cloud: '#3c4670', cloudShade: '#141a36', stars: 1, lights: 1, traffic: 0.3,
  // the look is the night's (owner, 2026-12-28): violet in the dark, amber under the lamps, hard contrast
  shade: 0.7, warm: 0.4, punch: 0.4,
};
const NOON: Omit<SkyKey, 'hour'> = {
  zenith: '#2f74de', horizon: '#bcd8f2', glow: '#fff5de', glowSize: 0.25,
  sun: '#fff6e6', sunLight: 2.2, ambient: '#e6eeff', ambientLight: 1.6,
  city: '#ffffff', cloud: '#ffffff', cloudShade: '#aebcd4', stars: 0, lights: 0, traffic: 1,
  ...PLAIN,
};

/** Keyframes round the clock; between two, everything blends. */
export const SKY: SkyKey[] = [
  { hour: 0, ...NIGHT },
  { hour: 4.4, ...NIGHT, horizon: '#2a3062' },
  // the blue hour, then the first light in the east
  { hour: 5.2, zenith: '#141c48', horizon: '#5c4277', glow: '#ff6f5e', glowSize: 0.55, sun: '#b39aff', sunLight: 0.45, ambient: '#5c5a9a', ambientLight: 0.7, city: '#5e5e8e', cloud: '#c06a8c', cloudShade: '#2c2450', stars: 0.45, lights: 1, traffic: 0.4, ...PLAIN },
  { hour: 5.75, zenith: '#2d3f86', horizon: '#ff8a6a', glow: '#ff4d2e', glowSize: 0.95, sun: '#ff7438', sunLight: 0.8, ambient: '#9a7aa6', ambientLight: 0.9, city: '#c88a8a', cloud: '#ff8a7a', cloudShade: '#5a3a78', stars: 0.1, lights: 0.8, traffic: 0.5, ...PLAIN },
  { hour: 6.3, zenith: '#4a70be', horizon: '#ffb27a', glow: '#ff7a2e', glowSize: 0.85, sun: '#ff9a4a', sunLight: 1.4, ambient: '#d4b4b4', ambientLight: 1.15, city: '#f0b494', cloud: '#ffc49a', cloudShade: '#8a5a86', stars: 0, lights: 0.2, traffic: 0.65, ...PLAIN },
  { hour: 7.3, zenith: '#3f78d4', horizon: '#ffd8b0', glow: '#ffc890', glowSize: 0.5, sun: '#ffdcaa', sunLight: 1.9, ambient: '#eee6f0', ambientLight: 1.45, city: '#fbe4d0', cloud: '#fff2e2', cloudShade: '#a8a4c0', stars: 0, lights: 0, traffic: 0.85, ...PLAIN },
  { hour: 9, ...NOON },
  { hour: 19.6, ...NOON },
  // the golden hour, then the sunset: the sky burns orange, pink and violet
  { hour: 20.8, zenith: '#3a6cc6', horizon: '#ffd6a2', glow: '#ffb860', glowSize: 0.5, sun: '#ffd08a', sunLight: 2.0, ambient: '#f4e4d8', ambientLight: 1.45, city: '#ffe2c4', cloud: '#ffeacc', cloudShade: '#a89ab4', stars: 0, lights: 0, traffic: 1, ...PLAIN },
  { hour: 21.5, zenith: '#34509e', horizon: '#ff9c52', glow: '#ff6a1e', glowSize: 0.85, sun: '#ff8a34', sunLight: 1.5, ambient: '#e4b49a', ambientLight: 1.2, city: '#f4b080', cloud: '#ffa864', cloudShade: '#8a4c86', stars: 0, lights: 0.3, traffic: 1, ...PLAIN },
  { hour: 22.0, zenith: '#2a2c78', horizon: '#ff5e4a', glow: '#ff3412', glowSize: 1, sun: '#ff4e1c', sunLight: 0.85, ambient: '#b47a9a', ambientLight: 0.95, city: '#c47c84', cloud: '#ff6a6e', cloudShade: '#5a2c72', stars: 0.05, lights: 0.8, traffic: 0.95, ...PLAIN },
  { hour: 22.55, zenith: '#18185a', horizon: '#c23a6a', glow: '#e0305a', glowSize: 0.8, sun: '#c86aa0', sunLight: 0.5, ambient: '#7a5a96', ambientLight: 0.75, city: '#7a5a84', cloud: '#c84a7a', cloudShade: '#2e1a4e', stars: 0.35, lights: 1, traffic: 0.85, ...PLAIN },
  { hour: 23.3, zenith: '#0b0f2c', horizon: '#3e3066', glow: '#5a2e6a', glowSize: 0.45, sun: '#a9bbff', sunLight: 0.5, ambient: '#5e66a8', ambientLight: 0.8, city: '#5a5e94', cloud: '#4e4272', cloudShade: '#16122e', stars: 0.85, lights: 1, traffic: 0.6, shade: 0.7, warm: 0.4, punch: 0.4 },
];

export type PhaseId = 'sunrise' | 'day' | 'sunset' | 'night';

export interface PhaseDef {
  id: PhaseId;
  /** From this hour to the next phase's `from`. */
  from: number;
  name: string;
  /** On the pause screen's button. */
  short: string;
  /** The HUD clock's colour. */
  accent: string;
}

export const PHASES: PhaseDef[] = [
  { id: 'sunrise', from: 5.2, name: 'Изгрев над Полигона', short: 'ИЗГРЕВ', accent: '#ff9a5a' },
  { id: 'day', from: 7.2, name: 'Слънчев софийски ден', short: 'ДЕН', accent: '#ffc233' },
  { id: 'sunset', from: 21.3, name: 'Залез над Полигона', short: 'ЗАЛЕЗ', accent: '#ff6a3d' },
  { id: 'night', from: 23.3, name: 'Нощ', short: 'НОЩ', accent: '#7f9cff' },
];
