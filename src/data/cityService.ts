import { PANEL_VAN, PANEL_VAN_FACE, heavy } from './sofiaTrucks';
import { ICE_CREAM } from './vendors';
import type { VehicleDef } from './vehicles';

/**
 * THE CITY AT WORK: vehicles that come by on a business of their own, each driven in its own way
 * (`round`: `systems/Rounds.ts`). Their moving parts and lettering: `render/three/workParts.ts`.
 * To add one: one entry here. Metres.
 */

const PILLARS = { b: '#15171a', c: 'body', cWidth: 0.2 };

export const CITY_SERVICE: VehicleDef[] = [
  heavy({
    // a MAN TGM with a rear-loading body: 9200 × 2550 × 3500 mm, wheelbase 4600 mm. It crawls
    // along the small streets and stops every few entrances to tip a bin
    id: 'dustcart', name: 'Боклукчийски камион', kind: 'truck', dims: [9.2, 2.55, 3.5, 4.6], weight: [0, 0],
    colors: ['#f1efe6'],
    shape: {
      kind: 'truck', ground: 0.55, nose: 0, belt: 1.7, beltRise: 0, bonnet: 0, windscreen: 0.16, rearWindow: 0, deck: 0,
      tumblehome: 0.95, pillars: PILLARS, cab: { windows: 1.15, length: 1.95, height: 2.9 }, cargo: { floor: 1.05, top: 3.4, color: '#2f8a4c' },
      corner: 0.14, lamps: { front: 0.78, rear: 1.3 }, wheel: 0.47,
    },
    face: {
      grille: { width: 0.62, height: 0.46, drop: -0.6, mesh: '#121315', bars: { dir: 'horizontal', count: 5, color: '#2c2e32' } },
      lamps: { width: 0.17, height: 0.13, drl: 'l' },
      tails: { width: 0.12, height: 0.1 },
    },
    features: ['truckMirrors', 'amberBeacons', 'binLift', 'slogan'],
    roads: ['residential', 'tertiary'],
    round: { around: 1, every: [20, 45], stops: [28, 45], wait: [5, 8], brake: 2, over: 0.4 },
    pace: { cruise: [0.4, 0.55] },
  }),
  heavy({
    // a MAN TGL with a flat bed and a crane behind the cab: 7300 × 2400 × 2700 mm, wheelbase 3900 mm.
    // It comes for badly parked cars (`TOWING` in towing.ts)
    id: 'towtruck', name: 'Паяк', kind: 'truck', dims: [7.3, 2.4, 2.7, 3.9], weight: [0, 0],
    colors: ['#e9b416'],
    shape: {
      kind: 'truck', ground: 0.5, nose: 0, belt: 1.55, beltRise: 0, bonnet: 0, windscreen: 0.16, rearWindow: 0, deck: 0,
      tumblehome: 0.95, pillars: PILLARS, cab: { windows: 1.1, length: 1.8, height: 2.6 }, cargo: { floor: 0.86, top: 1.02, color: '#3a3e44' },
      corner: 0.14, lamps: { front: 0.72, rear: 0.7 }, wheel: 0.42,
    },
    face: {
      grille: { width: 0.6, height: 0.4, drop: -0.5, mesh: '#121315', bars: { dir: 'horizontal', count: 4, color: '#2c2e32' } },
      lamps: { width: 0.17, height: 0.13, drl: 'l' },
      tails: { width: 0.12, height: 0.1 },
    },
    features: ['truckMirrors', 'amberBeacons', 'towCrane', 'slogan'],
    carries: { at: -1.4, height: 1.02 },
    pace: { cruise: [0.6, 0.75] },
  }),
  heavy({
    // a high-roofed Sprinter as Sofia's emergency centre runs them: 5932 × 2020 × 2820 mm, wheelbase
    // 3665 mm; white, the red band, blue beacons. It hurries to a hospital (`AMBULANCE` in ambulance.ts)
    id: 'ambulance', name: 'Линейка', kind: 'van', dims: [5.932, 2.02, 2.82, 3.665], weight: [0, 0],
    colors: ['#f3f2ec'],
    shape: { ...PANEL_VAN, nose: 1.0, belt: 1.25, bonnet: 1.0, windscreen: 0.7, cab: { windows: 0.95, glass: 2.08 }, lamps: { front: 1.02, rear: 0.85 } },
    face: PANEL_VAN_FACE,
    features: ['mirrors', 'medicalLivery', 'blueBeacons'],
    service: { driver: 'medic', crew: ['medic'], sirens: ['siren-wail', 'siren-hilo'], horn: 'van', maxSpeed: 36, accel: 7.5, health: 220 },
  }),
  heavy({
    // a high-roofed panel van turned into an ice-cream parlour: 5932 × 2020 × 2700 mm, wheelbase 3665 mm,
    // a hatch on its right side and a cone on its roof. It crawls round the blocks and stops for who waves
    id: 'icecream', name: 'Сладоледен бус', kind: 'van', dims: [5.932, 2.02, 2.7, 3.665], weight: [0, 0],
    colors: ['#f2a6c0', '#a9dccb'],
    shape: { ...PANEL_VAN, nose: 1.0, belt: 1.25, bonnet: 1.0, windscreen: 0.7, cab: { windows: 0.95, glass: 2.05 }, lamps: { front: 1.02, rear: 0.85 } },
    face: PANEL_VAN_FACE,
    features: ['mirrors', 'iceCreamParlour'],
    roads: ['residential', 'tertiary'],
    round: { around: 1, every: [50, 110], stops: [110, 200], wait: [10, 15], brake: 2.4, over: 0.5 },
    vendor: ICE_CREAM,
    pace: { cruise: [0.4, 0.5] },
  }),
];

/** What is written on the sides of a vehicle with the `slogan` part, by its id. */
export const SLOGANS: Record<string, string> = {
  dustcart: 'МИРИШЕ НА РАБОТА',
  towtruck: 'САМО ЗА МИНУТКА',
  ambulance: 'ЛИНЕЙКА',
  learner: 'УЧЕБЕН',
  icecream: 'СЛАДОЛЕД',
  weddingcar: 'МЛАДОЖЕНЦИ',
};
