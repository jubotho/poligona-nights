import type { EngineVoice, VehicleDef } from './vehicles';

/**
 * AEROPLANES — the small planes of a flying club, a single turboprop, and the airliners
 * of Sofia's airport up to a Boeing 747, each with its real size, wingspan and weight from
 * its spec sheet, the speed it lifts off at (`rotate`, km/h on the speedometer, as in
 * life) and its top speed level. They stand at Sofia airport (`src/data/airports.ts`).
 *
 * A plane flies by its own physics (`entities/flight.ts`): its engines pull as far as the
 * throttle lever is pushed (W / S move the lever), the wings lift as the square of the
 * speed (below `rotate` they cannot hold it up: a big plane needs the runway to get
 * there), the pilot pulls the nose up (Space) or pushes it down (Shift) as hard as `pull`
 * allows, and banks (A / D) to turn; let go and it levels its wings and its nose. It
 * lands on its wheels if it comes down gently enough (`gear`). Drawn by
 * `render/three/planeModel.ts`. To add one: one `plane({...})` entry. Measurements in metres.
 */
export interface PlaneStyle {
  /** A propeller on the nose (piston or turboprop) or jet engines under the wings. */
  kind: 'prop' | 'turboprop' | 'jet';
  /** Wings on top of the fuselage (struts down to it) or under it. */
  wing: 'high' | 'low';
  span: number;
  /** Chord of the wing at its root and its tip, how far back its tip sits, its dihedral (radians). */
  chord: [number, number];
  sweep: number;
  dihedral: number;
  /** The fuselage: its height (its width is the vehicle's `width`) and how high its belly stands on its wheels. */
  body: number;
  belly: number;
  /** The tailplane: span and chord; the fin: height above the fuselage and chord at its root; a T-tail sits the tailplane on top of the fin. */
  tail: { span: number; chord: number; fin: number; finChord: number; t?: boolean };
  /** The jet engines: where along the half-span they hang (0 root .. 1 tip), their radius and length. */
  engines: { at: number[]; r: number; length: number } | null;
  /** The upper deck of a 747: how far back from the nose its hump runs (share of the length). */
  hump?: number;
  /** A taildragger sits on its tail wheel, nose up (radians), until it rolls fast. */
  sits?: number;
  /** Rows of passenger windows (airliners), or the glazed cabin of a small plane. */
  windows: 'rows' | 'cabin';
  /** The paint, picked by the plane's id: fin and cheat line. The body is one of `colors`. */
  liveries: { tail: string; stripe: string }[];
  // ---- how it flies
  /** Lift-off speed and top speed level (km/h). */
  rotate: number;
  top: number;
  /** What its engines pull at full throttle (m/s² of acceleration standing still). */
  thrust: number;
  /** The hardest it may pull (g), the steepest bank (radians) and how fast it rolls (radians a second). */
  pull: number;
  bank: number;
  roll: number;
  /** The fastest it may come down onto its wheels (m/s): harder is a crash. */
  gear: number;
}

/** How every plane flies, before a model's own figures (`entities/flight.ts`). */
export const PLANES = {
  /** How fast W pushes the throttle lever forward and S pulls it back (its whole travel a second). */
  lever: { up: 0.5, down: 0.7 },
  /** Let go of the stick and the nose comes back level this quickly (1/s). */
  level: 0.6,
  /**
   * A bank turns a plane this many times as tight as it would a real one (as if gravity were
   * that much stronger for the turn alone, so holding its height costs no more): a real 747
   * takes two minutes to go round, too slow to fly over a city.
   */
  turn: 3,
  /** A plane nobody flies (its pilot gone) glides down at this angle (radians). */
  glide: 0.08,
  /** One burning with nobody at the controls goes down nose first, this steep (radians). */
  dive: 0.6,
  /** How hard Shift pushes the nose down, in g below holding it level. */
  push: 1.3,
  /** The wings stall below this share of the lift-off speed. */
  stall: 0.92,
  /** Slower than this through the air (m/s), as when a wall stopped it, it has no path to fly along: it falls nose down. */
  still: 1,
  /** How high a plane can climb (m above the ground): its engines fade over the last `thin` metres. */
  ceiling: 3000,
  thin: 800,
  /** Wheels rolling on the runway, and the brakes, slow it (m/s²). */
  rolling: 0.25,
  brakes: 2.6,
  /** A crash onto the ground: the damage for every m/s of coming down past what its wheels take, for a plane of health 100. */
  crash: 14,
  /** Below this height (m) its wheels are down. */
  gearDown: 40,
  /**
   * Up high the view reaches further (fog, the far end of the lens): once the camera is
   * `from` m over the ground, the view's distance grows by its own length every `per` m
   * higher, up to `most` times as far (`phone`: a phone's, which holds fewer tiles), and the
   * fog starts further out, from 0.3 of that distance on the ground to `clear` at the most.
   * Far tiles come coarse, so their number grows slowly with the distance.
   */
  view: { from: 10, per: 30, most: 24, phone: 10, clear: 0.7 },
  /** A plane left away from its stand, unseen this long (s), goes back to it (`systems/Airfield.ts`). */
  back: 120,
};

type Kind = PlaneStyle['kind'];
const VOICE: Record<Kind, EngineVoice> = {
  // a flat-four's drone and its propeller's beat
  prop: { idle: 36, range: 70, rough: 0.6, gears: 1, burble: 0.35, loud: 1.5 },
  // a turbine's whistle over a propeller's hum
  turboprop: { idle: 55, range: 90, rough: 0.25, gears: 1, whine: 0.8, loud: 1.6 },
  // the roar and whine of a turbofan
  jet: { idle: 70, range: 160, rough: 0.35, gears: 1, whine: 1, loud: 2 },
};

function plane(o: {
  id: string;
  name: string;
  kind: Kind;
  /** Length, fuselage width, fuselage height, overall height, wheelbase (m). */
  dims: [number, number, number, number, number];
  /** Weight as it takes off (kg), seats (the pilot too). */
  mass: number;
  seats: number;
  /** Nose wheel lock (radians) and health. */
  steer: number;
  health: number;
  colors: string[];
  style: Omit<PlaneStyle, 'kind' | 'body'>;
  engine?: Partial<EngineVoice>;
}): VehicleDef {
  const [length, width, body, height, wheelbase] = o.dims;
  return {
    id: o.id, name: o.name, seats: o.seats, length, width, mass: o.mass,
    maxSpeed: o.style.top / 3.6, reverseSpeed: 1.5, accel: o.style.thrust, brake: PLANES.brakes,
    grip: 14, driftGrip: 14, steer: o.steer, health: o.health,
    colors: o.colors,
    // never in traffic nor parked in the street: they stand at the airport
    trafficWeight: 0, parkedWeight: 0, driver: 'civilian', crew: [], siren: false,
    engine: { ...VOICE[o.kind], ...o.engine },
    // H: a small plane's beep, an airliner's deep horn
    horn: o.kind === 'jet' ? 'truck-2' : 'small-1',
    style: { cabinStart: 0.2, cabinEnd: 0.8, corner: 0.5, taper: 0, roof: 'body', glass: '#1a2430', trim: '#2a2d31', height, wheelbase },
    plane: { kind: o.kind, body, ...o.style },
    features: [],
  };
}

const WHITE = '#f2f3f4';

export const SOFIA_PLANES: VehicleDef[] = [
  // ---- small planes
  // Cessna 172 Skyhawk: 8.28 m long, 11.0 m span, 2.72 m high, 1157 kg at most; lifts off at about 55 kt, 230 km/h level
  plane({ id: 'c172', name: 'Cessna 172 Skyhawk', kind: 'prop', dims: [8.28, 1.12, 1.45, 2.72, 1.65], mass: 1100, seats: 4, steer: 0.6, health: 90,
    colors: [WHITE, WHITE, '#f4f1e8'],
    style: { wing: 'high', span: 11, chord: [1.63, 1.12], sweep: 0, dihedral: 0.03, belly: 0.55,
      tail: { span: 3.45, chord: 1.1, fin: 1.25, finChord: 1.4 }, engines: null, windows: 'cabin',
      liveries: [{ tail: '#c8102e', stripe: '#c8102e' }, { tail: '#1d4fa8', stripe: '#1d4fa8' }, { tail: '#1f7a3d', stripe: '#e0a81e' }],
      rotate: 100, top: 230, thrust: 2.2, pull: 3.8, bank: 1.05, roll: 1.6, gear: 3.5 } }),
  // Extra 330LX, an aerobatic two-seater: 6.95 m long, 7.5 m span, 870 kg; about 400 km/h, rolls a full turn in a second
  plane({ id: 'extra330', name: 'Extra 330LX', kind: 'prop', dims: [6.95, 0.95, 1.2, 2.62, 4.9], mass: 870, seats: 2, steer: 0.5, health: 80,
    colors: [WHITE, '#f2c21a'], engine: { idle: 44, range: 95, rough: 0.5, loud: 1.7 },
    style: { wing: 'low', span: 7.5, chord: [2.2, 1.2], sweep: 0.25, dihedral: 0, belly: 0.75, sits: 0.2,
      tail: { span: 2.9, chord: 0.95, fin: 1.1, finChord: 1.1 }, engines: null, windows: 'cabin',
      liveries: [{ tail: '#c8102e', stripe: '#c8102e' }, { tail: '#1d4fa8', stripe: '#c8102e' }, { tail: '#15171a', stripe: '#ff7a1a' }],
      rotate: 110, top: 400, thrust: 4.5, pull: 6, bank: 1.4, roll: 4, gear: 3 } }),
  // Pilatus PC-12: 14.4 m long, 16.28 m span, 4.26 m high, 4740 kg at most; a turboprop, about 520 km/h
  plane({ id: 'pc12', name: 'Pilatus PC-12', kind: 'turboprop', dims: [14.4, 1.65, 1.85, 4.26, 5.3], mass: 4500, seats: 9, steer: 0.7, health: 120,
    colors: [WHITE, WHITE, '#d9dbde'],
    style: { wing: 'low', span: 16.28, chord: [2.4, 1.2], sweep: 0.3, dihedral: 0.06, belly: 0.75,
      tail: { span: 5.2, chord: 1.4, fin: 2.5, finChord: 2.6, t: true }, engines: null, windows: 'cabin',
      liveries: [{ tail: '#1d3d6e', stripe: '#b8872a' }, { tail: '#8e1c22', stripe: '#8e1c22' }],
      rotate: 160, top: 520, thrust: 3, pull: 3.3, bank: 1, roll: 1.5, gear: 3 } }),
  // ---- airliners
  // Airbus A320: 37.57 m long, 35.8 m span (with sharklets), 11.76 m high, fuselage 3.95 m across; lifts off near 145 kt
  plane({ id: 'a320', name: 'Airbus A320', kind: 'jet', dims: [37.57, 3.95, 4.14, 11.76, 12.64], mass: 70000, seats: 180, steer: 1.1, health: 400,
    colors: [WHITE],
    style: { wing: 'low', span: 35.8, chord: [7, 1.6], sweep: 8, dihedral: 0.09, belly: 1.1,
      tail: { span: 12.45, chord: 3.6, fin: 5.9, finChord: 6.2 }, engines: { at: [0.34], r: 1.07, length: 4.4 }, windows: 'rows',
      liveries: [{ tail: '#1d3d8f', stripe: '#1d3d8f' }, { tail: '#e0601a', stripe: '#3d4248' }, { tail: '#0f7a5a', stripe: '#c8102e' }],
      rotate: 265, top: 830, thrust: 2.2, pull: 2.5, bank: 1, roll: 1, gear: 3 } }),
  // Boeing 737-800: 39.47 m long, 35.8 m span (with winglets), 12.55 m high, fuselage 3.76 m across
  plane({ id: 'b738', name: 'Boeing 737-800', kind: 'jet', dims: [39.47, 3.76, 4.01, 12.55, 15.6], mass: 70000, seats: 189, steer: 1.1, health: 400,
    colors: [WHITE],
    style: { wing: 'low', span: 35.8, chord: [7.3, 1.25], sweep: 8.4, dihedral: 0.1, belly: 0.75,
      tail: { span: 14.35, chord: 3.8, fin: 6.4, finChord: 6.8 }, engines: { at: [0.32], r: 1.0, length: 4.6 }, windows: 'rows',
      liveries: [{ tail: '#0a7a8a', stripe: '#0a7a8a' }, { tail: '#e0601a', stripe: '#e0601a' }, { tail: '#2a2d31', stripe: '#c8102e' }],
      rotate: 275, top: 840, thrust: 2.2, pull: 2.5, bank: 1, roll: 1, gear: 3 } }),
  // Boeing 747-400: 70.66 m long, 64.44 m span, 19.41 m high, fuselage 6.5 m across, four engines; lifts off near 180 kt
  plane({ id: 'b744', name: 'Boeing 747-400', kind: 'jet', dims: [70.66, 6.5, 7.9, 19.41, 25.6], mass: 330000, seats: 416, steer: 1.0, health: 600,
    colors: [WHITE], engine: { idle: 58, range: 140, loud: 2.4 },
    style: { wing: 'low', span: 64.44, chord: [14.5, 4], sweep: 22, dihedral: 0.12, belly: 1.6, hump: 0.33,
      tail: { span: 22.17, chord: 6.5, fin: 10.6, finChord: 12 }, engines: { at: [0.4, 0.69], r: 1.35, length: 6.2 }, windows: 'rows',
      liveries: [{ tail: '#a3141f', stripe: '#a3141f' }, { tail: '#123b7a', stripe: '#c9a227' }, { tail: '#1d6b3a', stripe: '#1d6b3a' }],
      rotate: 330, top: 910, thrust: 2.0, pull: 2.5, bank: 1, roll: 0.8, gear: 3 } }),
];
