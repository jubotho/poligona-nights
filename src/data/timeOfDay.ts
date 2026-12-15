/**
 * TIME-OF-DAY PRESETS — the `T` key cycles through these. Add a preset to add a
 * lighting mood; the renderer reads every value generically.
 */
export interface TimePreset {
  id: 'day' | 'dusk' | 'night';
  name: string;
  /** On the pause screen's button. */
  short: string;
  /** Colour of the light on people and cars (255,255,255 = plain daylight). */
  ambient: [number, number, number];
  /** Direction the sun throws shadows (unit-ish vector, y down) and how long they are: where the sun stands. */
  shadowDir: [number, number];
  shadowLen: number;
  /** 0..1 — headlights, tail lights, glowing effects. */
  lights: number;
  /** Accent used by the HUD clock chip. */
  accent: string;
  /** How much of the afternoon's moving traffic is out (1 = all of `WORLD_CONFIG.ambient.traffic`). */
  traffic: number;
}

export const TIME_PRESETS: TimePreset[] = [
  {
    id: 'day', name: 'Златен софийски следобед', short: 'ДЕН',
    // the sun stands where it stood when the aerial photos were taken, so drawn and photographed shadows agree
    ambient: [255, 255, 255], shadowDir: [-0.8, -0.6], shadowLen: 15,
    lights: 0, accent: '#ffc233', traffic: 1,
  },
  {
    id: 'dusk', name: 'Неонов здрач', short: 'ЗДРАЧ',
    ambient: [158, 118, 158], shadowDir: [0.93, -0.36], shadowLen: 20,
    lights: 1, accent: '#ff7a59', traffic: 0.85,
  },
  {
    id: 'night', name: 'Полунощ', short: 'НОЩ',
    ambient: [54, 62, 112], shadowDir: [-0.5, -0.86], shadowLen: 6,
    lights: 1, accent: '#6f8cff', traffic: 0.3,
  },
];
