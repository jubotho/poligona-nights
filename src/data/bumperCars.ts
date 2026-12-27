import type { EngineVoice, VehicleDef } from './vehicles';

/**
 * BUMPER CARS: a fairground dodgem on big road tyres. It drives as any car does; what is
 * its own is how it meets others (`BumperDef`, worked out in `systems/Bumpers.ts`), and its
 * open body with the driver to be seen (`render/three/bumperModel.ts`).
 *
 * To add one: a `bumperCar({...})` entry. Measurements in metres.
 */
export interface BumperDef {
  /**
   * The share of a knock with an ordinary car that it feels itself (0..1): the other car takes
   * the rest. It feels more of one heavier than `against` kg (by the square root), at most `mostFelt`.
   */
  feels: number;
  against: number;
  mostFelt: number;
  /** The rubber springs back: the two part at this share of the speed they met at, at most `most` m/s. */
  bounce: number;
  most: number;
  /** The other is thrown off up to this far (radians) to either side of the push, spinning at up to `spin` rad/s. */
  astray: number;
  spin: number;
  /** It harms nobody's car: neither the knock nor, for this many seconds, what the one thrown off runs into. */
  unharmed: number;
  /** The share of a crash's damage it takes, and of the shake its driver feels. */
  harm: number;
  shake: number;
  look: BumperLook;
}

export interface BumperLook {
  /** Radius and width of its tyres. */
  tyre: { radius: number; width: number };
  /** Stripes, flag and wheel rims. */
  accent: string;
  /** The rubber ring round it. */
  ring: string;
}

const ENGINE: EngineVoice = { idle: 82, range: 230, rough: 0.12, gears: 2, whine: 0.7 };

function bumperCar(o: {
  id: string;
  name: string;
  /** Length over the ring, width over the tyres, height of the seat's back, wheelbase. */
  dims: [number, number, number, number];
  mass: number;
  colors: string[];
  look: BumperLook;
}): VehicleDef {
  const [length, width, height, wheelbase] = o.dims;
  return {
    id: o.id, name: o.name, length, width, mass: o.mass,
    // the driver alone: one riding along would need a seat of their own to be seen in
    seats: 1,
    maxSpeed: 38, reverseSpeed: 16, accel: 14, brake: 22, grip: 30, driftGrip: 7.5, steer: 0.62, health: 200,
    engine: ENGINE, horn: 'small-2',
    colors: o.colors,
    trafficWeight: 0, parkedWeight: 0, driver: 'civilian', crew: [], siren: false,
    style: { cabinStart: 0.3, cabinEnd: 0.6, corner: 0.5, taper: 0, roof: 'body', glass: '#1a2430', trim: '#16171a', height, wheelbase },
    bumper: { feels: 0.08, against: 1500, mostFelt: 0.5, bounce: 1.3, most: 12, astray: 1.05, spin: 5, unharmed: 4, harm: 0.12, shake: 0.35, look: o.look },
    features: [],
  };
}

export const BUMPER_CARS: VehicleDef[] = [
  bumperCar({
    id: 'dodgem', name: 'Блъскаща количка', dims: [2.9, 2.12, 1.3, 1.76], mass: 800,
    colors: ['#d3122a', '#1557d6', '#12a150', '#7a2bd6'],
    look: { tyre: { radius: 0.46, width: 0.32 }, accent: '#ffd21f', ring: '#17181b' },
  }),
];
