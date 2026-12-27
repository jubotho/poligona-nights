import type { EngineVoice, VehicleDef } from './vehicles';

/**
 * SOFIA'S MOTORBIKES — the superbikes you hear down Цариградско шосе on a summer night,
 * the naked bikes and the big adventure tourer of the weekend, and the scooters of
 * every day, each with its real size, weight, seat height and wheelbase from its spec
 * sheet, its usual colours, and how it pulls (scaled like the cars: accel ≈ 1.8 × (100
 * km/h ÷ its 0–100 time in m/s), top speed ≈ 0.2 × its real top speed in km/h).
 *
 * A bike rides by its own physics (`entities/bikeRide.ts`): it leans into a turn, as far
 * as `lean` and as quickly as `leanRate`, and the lean and the speed make the turn; the
 * front wheel lifts under hard throttle (`wheelie`); a hard crash throws its rider off
 * (`MOTORBIKES.throw`). Drawn by `render/three/bikeModel.ts`, its rider sat on it by
 * `render/three/riderPose.ts`. To add one: one `bike({...})` entry. Measurements in metres.
 */
export interface BikeStyle {
  /** Faired superbike, naked roadster, tall adventure tourer, or step-through scooter. */
  kind: 'sport' | 'naked' | 'adventure' | 'scooter';
  /** Seat height above the road. */
  seat: number;
  /** Tyre radius, front and rear. */
  wheels: [number, number];
  /** The second colour of the bodywork: the belly pan, the tail's stripe, the scooter's floor. */
  accent: string;
  /** Frame, wheels and engine covers. */
  frame: string;
  /** Deepest lean (radians) and how fast it leans in and out (radians a second). */
  lean: number;
  leanRate: number;
  /** How readily the front wheel lifts under full throttle, 0 (never) .. 1. */
  wheelie: number;
  /** How the rider sits: 0 upright, 1 tucked flat over the tank behind the screen. */
  tuck: number;
}

/** What a bike's crash does to its rider, and how they land (`entities/Fling.ts`). */
export const MOTORBIKES = {
  /**
   * A knock faster than `at` m/s (along the push) throws a rider of the traffic off, and
   * a player only past `atPlayer` (they hold on harder): they fly on with the bike's
   * speed (`keep` of it) and up by `up` m/s for every m/s of the knock (at most
   * `upMost`), tumble, bounce once keeping `bounce` of their speed, slide along the road
   * until they stop (`slide` m/s²) and lie `lie` seconds before they get up. The bike on
   * its side slides to a stop at `bikeSlide` m/s². Nobody is hurt: nobody bleeds, nobody dies.
   */
  throw: { at: 7, atPlayer: 13, keep: 0.6, up: 0.12, upMost: 3, bounce: 0.5, slide: 20, bikeSlide: 30, lie: 1.4, getUp: 1.1, gravity: 9.8 },
  /**
   * How much tighter than a real bike a lean turns it: the lean is the one a real bike
   * would show, the turn this many times as tight (a real one at speed swings wider than a
   * car turns, and felt sluggish to play).
   */
  turn: 3,
  /** A bike nobody rides leans on its side stand (radians, to the left). */
  stand: 0.2,
  /** How far below the seat a rider's eyes are when tucked and upright (m above the seat). */
  eyes: { upright: 0.78, tucked: 0.5 },
  /** Riders wear a helmet: its colours (picked by the bike's id). */
  helmets: ['#15171a', '#e9eaec', '#c8102e', '#1d4fa8', '#f2c21a', '#3d4248'],
};

type Kind = BikeStyle['kind'];
/** A superbike's top speed in the game (km/h), whatever its spec sheet says (owner, 2026-12-21). */
const SPORT_TOP_KMH = 350;
/** How each kind rides and sounds, before a model's own figures. */
const RIDE: Record<Kind, Pick<VehicleDef, 'reverseSpeed' | 'brake' | 'grip' | 'driftGrip' | 'steer' | 'health'> & { engine: EngineVoice; style: Omit<BikeStyle, 'seat' | 'wheels' | 'accent' | 'frame'> }> = {
  // an inline four screaming to 14 000 rpm
  sport: {
    reverseSpeed: 1.6, brake: 26, grip: 36, driftGrip: 8, steer: 0.62, health: 70,
    engine: { idle: 92, range: 440, rough: 0.12, gears: 6, crackle: 0.65, loud: 1.3 },
    style: { kind: 'sport', lean: 0.95, leanRate: 2.6, wheelie: 0.85, tuck: 0.85 },
  },
  naked: {
    reverseSpeed: 1.6, brake: 24, grip: 33, driftGrip: 7.6, steer: 0.66, health: 70,
    engine: { idle: 72, range: 330, rough: 0.28, gears: 6, crackle: 0.7, loud: 1.2 },
    style: { kind: 'naked', lean: 0.85, leanRate: 2.9, wheelie: 1, tuck: 0.3 },
  },
  adventure: {
    reverseSpeed: 1.6, brake: 22, grip: 30, driftGrip: 7.4, steer: 0.68, health: 80,
    engine: { idle: 54, range: 230, rough: 0.45, gears: 6, burble: 0.35, crackle: 0.3, loud: 1.05 },
    style: { kind: 'adventure', lean: 0.78, leanRate: 2.4, wheelie: 0.45, tuck: 0.05 },
  },
  scooter: {
    reverseSpeed: 1.4, brake: 18, grip: 26, driftGrip: 7, steer: 0.72, health: 55,
    engine: { idle: 88, range: 170, rough: 0.4, gears: 1, loud: 0.7 },
    style: { kind: 'scooter', lean: 0.7, leanRate: 2.6, wheelie: 0, tuck: 0 },
  },
};

function bike(o: {
  id: string;
  name: string;
  kind: Kind;
  /** Length, width (bars), height, wheelbase, seat height (m). */
  dims: [number, number, number, number, number];
  /** Weight with fuel (kg), top speed (km/h), 0–100 (s). */
  figures: [number, number, number];
  /** Tyre radius front and rear (m). */
  wheels: [number, number];
  colors: string[];
  accent: string;
  frame?: string;
  /** In traffic, parked, and on a busy road (`busyRoads`, in place of the traffic weight). */
  weight: [number, number, number];
  /** How much faster than the road it rides in traffic (its share of the road's speed), and on a busy road. */
  pace?: VehicleDef['pace'];
  engine?: Partial<EngineVoice>;
  ride?: Partial<BikeStyle>;
}): VehicleDef {
  const [length, width, height, wheelbase, seat] = o.dims;
  const [mass, top, sprint] = o.figures;
  const r = RIDE[o.kind];
  const { style, engine, ...ride } = r;
  return {
    id: o.id, name: o.name, length, width, ...ride,
    // the rider alone: one riding along would need a pose of their own behind
    seats: 1,
    // the rider's weight rides with it
    mass: mass + 80,
    maxSpeed: o.kind === 'sport' ? Math.round(SPORT_TOP_KMH / 3.6) : Math.round(top * 0.2),
    accel: Math.round(((1.8 * 27.8) / sprint) * 10) / 10,
    engine: { ...engine, ...o.engine },
    horn: 'small-1',
    colors: o.colors,
    trafficWeight: o.weight[0], parkedWeight: o.weight[1], driver: 'civilian', crew: [], siren: false,
    pace: { busyWeight: o.weight[2], ...o.pace },
    style: {
      cabinStart: 0.3, cabinEnd: 0.7, corner: 0.5, taper: 0, roof: 'body', glass: '#1a2430', trim: '#16171a',
      height, wheelbase,
    },
    bike: { ...style, seat, wheels: o.wheels, accent: o.accent, frame: o.frame ?? '#1b1c1f', ...o.ride },
    features: [],
  };
}

/** Superbikes ride fast down a busy road, and overtake. */
const FAST: VehicleDef['pace'] = { cruise: [1.05, 1.3], busy: [1.6, 2.1], overtake: true };

export const SOFIA_BIKES: VehicleDef[] = [
  // ---- superbikes
  // YZF-R1 (2020): 2055 × 690 × 1165 mm, wheelbase 1405 mm, seat 855 mm, 201 kg; 0–100 in 3.0 s, 299 km/h
  bike({ id: 'r1', name: 'Yamaha YZF-R1', kind: 'sport', dims: [2.055, 0.69, 1.165, 1.405, 0.855], figures: [201, 299, 3.0], wheels: [0.3, 0.315],
    colors: ['#1b3f9c', '#1b3f9c', '#16171a', '#d9dbde'], accent: '#e9ebee', weight: [0.22, 0.12, 2.4], pace: FAST }),
  // CBR1000RR-R Fireblade SP: 2100 × 745 × 1140 mm, wheelbase 1455 mm, seat 830 mm, 201 kg; 2.9 s, 299 km/h
  bike({ id: 'fireblade', name: 'Honda CBR1000RR-R Fireblade', kind: 'sport', dims: [2.1, 0.745, 1.14, 1.455, 0.83], figures: [201, 299, 2.9], wheels: [0.3, 0.315],
    colors: ['#c8102e', '#c8102e', '#16171a'], accent: '#eef0f2', weight: [0.2, 0.1, 2.2], pace: FAST }),
  // Ninja ZX-10R: 2085 × 750 × 1185 mm, wheelbase 1450 mm, seat 835 mm, 207 kg; 3.0 s, 299 km/h
  bike({ id: 'zx10r', name: 'Kawasaki Ninja ZX-10R', kind: 'sport', dims: [2.085, 0.75, 1.185, 1.45, 0.835], figures: [207, 299, 3.0], wheels: [0.3, 0.315],
    colors: ['#5bbf21', '#5bbf21', '#16171a'], accent: '#16171a', weight: [0.18, 0.1, 2.2], pace: FAST }),
  // Panigale V4 S: 2110 × 750 × 1150 mm, wheelbase 1469 mm, seat 850 mm, 195 kg; 2.9 s, 300 km/h. The V4's growl.
  bike({ id: 'panigale', name: 'Ducati Panigale V4', kind: 'sport', dims: [2.11, 0.75, 1.15, 1.469, 0.85], figures: [195, 300, 2.9], wheels: [0.3, 0.315],
    colors: ['#c4141c', '#c4141c', '#c4141c', '#16171a'], accent: '#c4141c', frame: '#c4141c', weight: [0.15, 0.08, 1.8], pace: FAST,
    engine: { idle: 70, range: 380, rough: 0.3, burble: 0.35, crackle: 0.9, loud: 1.4 } }),
  // S 1000 RR: 2073 × 848 × 1205 mm, wheelbase 1457 mm, seat 832 mm, 197 kg; 3.1 s, 303 km/h
  bike({ id: 's1000rr', name: 'BMW S 1000 RR', kind: 'sport', dims: [2.073, 0.76, 1.205, 1.457, 0.832], figures: [197, 303, 3.1], wheels: [0.3, 0.315],
    colors: ['#e9eaec', '#e9eaec', '#16171a', '#a7acb2'], accent: '#1d4fa8', weight: [0.18, 0.1, 2.0], pace: FAST }),
  // GSX-R1000R: 2075 × 705 × 1145 mm, wheelbase 1420 mm, seat 825 mm, 203 kg; 3.0 s, 299 km/h
  bike({ id: 'gsxr', name: 'Suzuki GSX-R1000', kind: 'sport', dims: [2.075, 0.705, 1.145, 1.42, 0.825], figures: [203, 299, 3.0], wheels: [0.3, 0.315],
    colors: ['#1d4fa8', '#1d4fa8', '#16171a'], accent: '#e9ebee', weight: [0.15, 0.08, 1.8], pace: FAST }),
  // ---- naked bikes and the adventure tourer
  // MT-09: 2090 × 820 × 1190 mm, wheelbase 1430 mm, seat 825 mm, 189 kg; 3.3 s, 230 km/h. A triple.
  bike({ id: 'mt09', name: 'Yamaha MT-09', kind: 'naked', dims: [2.09, 0.82, 1.19, 1.43, 0.825], figures: [189, 230, 3.3], wheels: [0.3, 0.315],
    colors: ['#2b3240', '#2b3240', '#1f4aa8', '#8a8f96'], accent: '#1f4aa8', weight: [0.3, 0.25, 0.8], pace: { cruise: [1, 1.2], busy: [1.25, 1.6], overtake: true } }),
  // Z900: 2070 × 825 × 1080 mm, wheelbase 1450 mm, seat 800 mm, 212 kg; 3.6 s, 240 km/h
  bike({ id: 'z900', name: 'Kawasaki Z900', kind: 'naked', dims: [2.07, 0.825, 1.08, 1.45, 0.8], figures: [212, 240, 3.6], wheels: [0.3, 0.315],
    colors: ['#2a2d2f', '#2a2d2f', '#5bbf21', '#8e1c22'], accent: '#5bbf21', weight: [0.25, 0.2, 0.7], pace: { cruise: [1, 1.2], busy: [1.25, 1.6], overtake: true } }),
  // R 1250 GS: 2207 × 952 × 1430 mm, wheelbase 1525 mm, seat 850 mm, 249 kg; 3.6 s, 220 km/h. The boxer twin.
  bike({ id: 'gs', name: 'BMW R 1250 GS', kind: 'adventure', dims: [2.207, 0.952, 1.43, 1.525, 0.85], figures: [249, 220, 3.6], wheels: [0.34, 0.33],
    colors: ['#e7e8ea', '#2d3b55', '#3a3d40'], accent: '#2d3b55', frame: '#2a2c2f', weight: [0.3, 0.3, 0.5] }),
  // ---- scooters
  // PCX 125: 1935 × 740 × 1105 mm, wheelbase 1315 mm, seat 764 mm, 130 kg; about 100 km/h
  bike({ id: 'pcx', name: 'Honda PCX 125', kind: 'scooter', dims: [1.935, 0.74, 1.105, 1.315, 0.764], figures: [130, 100, 10], wheels: [0.27, 0.26],
    colors: ['#f2f2f0', '#1c1d20', '#8b1c1f', '#6e7378'], accent: '#1c1d20', weight: [0.5, 0.9, 0.3] }),
  // XMAX 300: 2185 × 775 × 1415 mm, wheelbase 1540 mm, seat 795 mm, 180 kg; 0–100 in about 8 s, 140 km/h
  bike({ id: 'xmax', name: 'Yamaha XMAX 300', kind: 'scooter', dims: [2.185, 0.775, 1.415, 1.54, 0.795], figures: [180, 140, 8], wheels: [0.3, 0.29],
    colors: ['#2d3035', '#e6e6e6', '#1f3b70'], accent: '#16171a', weight: [0.35, 0.6, 0.3] }),
];
