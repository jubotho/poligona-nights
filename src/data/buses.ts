import { heavy } from './sofiaTrucks';
import type { VehicleDef } from './vehicles';

/**
 * THE CITY'S BUSES: the articulated Mercedes Conecto G in Sofia's old orange and white (50 of
 * them, from 2003): 17.88 × 2.5 × 2.99 m. It is two vehicles, as an articulated lorry is
 * (`systems/Hitches.ts`): the front half `tows` the rear one, coupled in the middle of the
 * bellows between them. A bus with `line` drives in the lane by the kerb and pulls in at the
 * real stops of the map (`systems/BusLine.ts`); it is not in the mix of the traffic
 * (`weight` 0) but kept in a number of its own round every player (`BUS_LINE.around`). To add one: a front (and a rear) `heavy({...})`
 * entry with a `bus` shape. Metres.
 */

/** How a bus of a line drives. */
export const BUS_LINE = {
  /** The most of them kept round a player, where there are big streets, and how long after one came the next may (s). */
  around: 2,
  every: [10, 25] as [number, number],
  /** How long it stands at a stop, its doors open (s). */
  wait: [4, 7] as [number, number],
  /** How far ahead a stop is seen (m), and how far to the side of the carriageway its sign may stand. */
  look: 45,
  aside: 5,
  /** How gently it brakes for one (m/s²). */
  brake: 1.7,
  /** The signs of one stop are often several: none within this many metres of the last one served counts again. */
  apart: 45,
  /** How far over to the kerb it pulls in (m), and how fast (share a second). */
  over: 1.6,
  pull: 0.5,
};

/** What the boards over the windscreen and by the door say: real lines and where they end. */
export const BUS_SIGNS: readonly { line: string; to: string }[] = [
  { line: '76', to: 'Гоце Делчев' },
  { line: '84', to: 'Летище София' },
  { line: '88', to: 'Зоопарк' },
  { line: '111', to: 'Люлин 1, 2' },
  { line: '204', to: 'Дружба 2' },
  { line: '213', to: 'Централна гара' },
  { line: '304', to: 'Дружба 2' },
  { line: '404', to: 'Централна гара' },
];

const ORANGE = '#ff9612';
const PILLARS = { b: '#15171a', c: 'body', cWidth: 0.2 };
const FACE_LAMPS = { lamps: { width: 0.2, height: 0.17, drl: 'none' as const }, tails: { width: 0.09, height: 0.42 } };
/** Between the halves: how far each stands from the joint. */
const BELLOWS = 0.5;
const FRONT = 10.3;
const REAR = 6.58;

export const SOFIA_BUSES: VehicleDef[] = [
  heavy({
    id: 'conecto', name: 'Mercedes-Benz Conecto G', kind: 'bus', dims: [FRONT, 2.5, 2.99, 5.8], weight: [0, 0],
    colors: [ORANGE], roof: '#f3f2ec',
    shape: {
      kind: 'bus', ground: 0.3, nose: 0, belt: 1.3, beltRise: 0, bonnet: 0, windscreen: 0.14, rearWindow: 0, deck: 0,
      tumblehome: 0.985, pillars: PILLARS, corner: 0.22, lamps: { front: 0.72, rear: 0.9 }, wheel: 0.48,
      bus: { joint: 'rear', doors: [4.22, -0.75], bellows: BELLOWS },
    },
    face: { grille: { width: 0.34, height: 0.05, drop: -0.2, mesh: '#16181b' }, ...FACE_LAMPS },
    axles: [2.6, -3.35],
    features: ['truckMirrors', 'busDoors', 'busFront', 'busSigns', 'bellows'],
    roads: ['trunk', 'primary', 'secondary', 'tertiary', 'link'],
    tows: { trailer: 'conecto_rear', at: FRONT / 2 + BELLOWS },
    line: true,
    pace: { cruise: [0.66, 0.84] },
  }),
  heavy({
    // the rear half: one axle, two doors, the engine at the back
    id: 'conecto_rear', name: 'Mercedes-Benz Conecto G', kind: 'busRear', dims: [REAR, 2.5, 2.99, 0], weight: [0, 0],
    colors: [ORANGE], roof: '#f3f2ec',
    shape: {
      kind: 'bus', ground: 0.3, nose: 0, belt: 1.3, beltRise: 0, bonnet: 0, windscreen: 0, rearWindow: 0, deck: 0,
      tumblehome: 0.985, pillars: PILLARS, corner: 0.22, lamps: { front: 0, rear: 0.95 }, wheel: 0.48,
      bus: { joint: 'front', doors: [1.55, -2.0], bellows: BELLOWS },
    },
    face: { grille: { width: 0, height: 0, mesh: '#16181b' }, ...FACE_LAMPS },
    axles: [-0.25],
    features: ['busDoors', 'busBack'],
    // the joint is ahead of its own front, in the middle of the bellows
    towed: { kingpin: -BELLOWS },
  }),
];
