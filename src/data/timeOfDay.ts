/**
 * TIME-OF-DAY PRESETS — the `T` key cycles through these. Add a preset to add a
 * lighting mood; the renderer reads every value generically.
 */
export interface TimePreset {
  id: 'day' | 'dusk' | 'night';
  name: string;
  /** Colour multiplied over the whole world (255,255,255 = untouched). */
  ambient: [number, number, number];
  /** Direction the sun throws shadows (unit-ish vector, y down), length in px per metre of height. */
  shadowDir: [number, number];
  shadowLen: number;
  shadowColor: string;
  /** 0..1 — street lamps, headlights, lit windows, glow sprites. */
  lights: number;
  /** Colour grade laid on top with soft-light blending. */
  grade: string;
  /** Wall brightness on the sunlit / shaded side (-1..1, see `shade`). */
  wallLit: number;
  wallShade: number;
  /** Fraction of windows that are lit. */
  windowsLit: number;
  /** Accent used by the HUD clock chip. */
  accent: string;
}

export const TIME_PRESETS: TimePreset[] = [
  {
    id: 'day', name: 'Golden Sofia Afternoon',
    // the sun stands where it stood when the aerial photos were taken, so drawn and photographed shadows agree
    ambient: [255, 255, 255], shadowDir: [-0.8, -0.6], shadowLen: 15, shadowColor: 'rgba(28,20,52,0.36)',
    lights: 0, grade: 'rgba(255,178,84,0.13)', wallLit: 0.16, wallShade: -0.3, windowsLit: 0, accent: '#ffc233',
  },
  {
    id: 'dusk', name: 'Neon Dusk',
    ambient: [158, 118, 158], shadowDir: [0.93, -0.36], shadowLen: 20, shadowColor: 'rgba(30,12,48,0.26)',
    lights: 1, grade: 'rgba(255,110,60,0.16)', wallLit: 0.08, wallShade: -0.32, windowsLit: 0.3, accent: '#ff7a59',
  },
  {
    id: 'night', name: 'Midnight',
    ambient: [54, 62, 112], shadowDir: [-0.5, -0.86], shadowLen: 6, shadowColor: 'rgba(4,6,20,0.3)',
    lights: 1, grade: 'rgba(40,70,190,0.12)', wallLit: -0.04, wallShade: -0.3, windowsLit: 0.42, accent: '#6f8cff',
  },
];
