import type { VendorDef } from './vehicles';

/**
 * SOLD FROM A VAN — a vehicle on its rounds that sells one thing from a hatch (`vendor` on its
 * entry): it stops for whoever waves at it (`game/Vendors.ts`), and plays its tune as it goes.
 * To add one: a vehicle with `round` and `vendor`, its food in `STREET_FOODS` (food.ts). Metres.
 */
export const ICE_CREAM: VendorDef = {
  food: 'ice_cream',
  hatch: -0.6,
  reach: 2.6,
  hail: 24,
  tune: 'ice-cream',
};

/** A tune a van plays over and over: our own, note by note. */
export interface TuneDef {
  /** Seconds a beat, and the rest before it starts again. */
  beat: number;
  rest: number;
  /** [semitones over C6, beats]; null: a silence. */
  notes: [number | null, number][];
  /** Heard this far (m), and how loud beside it (0..1). */
  reach: number;
  level: number;
}

export const TUNES: Record<string, TuneDef> = {
  // a music box a little too cheerful for the tower blocks: up the chord, a stumble, and down again in a minor
  'ice-cream': {
    beat: 0.2, rest: 2.4, reach: 85, level: 0.16,
    notes: [
      [-5, 1], [0, 1], [4, 1], [7, 2], [4, 1], [9, 2], [7, 1], [null, 1],
      [5, 1], [2, 1], [-1, 1], [5, 2], [2, 1], [4, 3], [null, 1],
      [-5, 1], [0, 1], [4, 1], [7, 2], [11, 1], [12, 2], [9, 1], [null, 1],
      [8, 1], [7, 1], [3, 1], [2, 2], [-1, 1], [0, 4],
    ],
  },
};
