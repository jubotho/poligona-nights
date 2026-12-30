import { LEARNER } from './learner';
import type { BodyShape, CarFace, DriftDef, LearnerDef, VehicleDef } from './vehicles';

/**
 * SOFIA'S EVERYDAY CARS — the makes and models most driven in Sofia, each in its most
 * common generation, with real dimensions and wheelbase from the spec sheets, the
 * body and face that tell the model apart (no badges), and its usual colours (the
 * most common one listed several times). Traffic and parking pick them by `weight`.
 * At the end, the sports and supercars people stop to look at: rare, and for sale.
 *
 * To add a model: one `car({...})` entry. Measurements in metres.
 */

const C = {
  white: '#eceeef',
  pearl: '#f3f2ec',
  silver: '#b1b6bb',
  grey: '#6e7378',
  graphite: '#3f4348',
  black: '#15171a',
  navy: '#1f2c46',
  blue: '#2e5288',
  red: '#8e1c22',
  brown: '#5b4032',
  green: '#2f4a3c',
};
const CHROME = '#c9ccd0';
const MESH = '#16181b';

type Size = 'small' | 'mid' | 'premium' | 'suv' | 'sport' | 'super';
/** The horns each size of car may have (`HORN_SOUNDS`); each model keeps one of them, picked by its id. */
const HORNS: Record<Size, string[]> = {
  small: ['small-1', 'small-2', 'car-3', 'car-5'],
  mid: ['car-1', 'car-3', 'car-4', 'car-5'],
  premium: ['car-2', 'car-1', 'car-4'],
  suv: ['car-1', 'car-2', 'car-4'],
  sport: ['car-2', 'car-4'],
  super: ['car-2', 'car-4', 'car-1'],
};
/** The radio stations each size of car has on (`STATIONS`, radio.ts), unless the model has its own (`radio`). */
const RADIO: Record<Size, string[]> = {
  small: ['radio1', 'city', 'nrj90s', 'cassette'],
  mid: ['radio1', 'bgradio', 'nrj90s', 'city'],
  premium: ['nova', 'nrj', 'nightline'],
  suv: ['nrj', 'city', 'radio1rock'],
  sport: ['maze', 'broken', 'nova'],
  super: ['maze', 'broken', 'nightline'],
};
/** A model's own pick from a list: the same every time, different from model to model. */
const pickBy = (id: string, list: string[]): string => list[[...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % list.length];
/** How each size of car drives and sounds. */
const DRIVE: Record<Size, Pick<VehicleDef, 'mass' | 'maxSpeed' | 'reverseSpeed' | 'accel' | 'brake' | 'grip' | 'driftGrip' | 'steer' | 'health' | 'engine'>> = {
  small: { mass: 1100, maxSpeed: 33, reverseSpeed: 14, accel: 8, brake: 17, grip: 24, driftGrip: 6.8, steer: 0.6, health: 100, engine: { idle: 60, range: 150, rough: 0.4 } },
  mid: { mass: 1350, maxSpeed: 36, reverseSpeed: 15, accel: 9, brake: 18, grip: 25, driftGrip: 7, steer: 0.58, health: 115, engine: { idle: 56, range: 150, rough: 0.3 } },
  premium: { mass: 1650, maxSpeed: 41, reverseSpeed: 17, accel: 10.5, brake: 20, grip: 27, driftGrip: 7.2, steer: 0.56, health: 130, engine: { idle: 52, range: 165, rough: 0.18 } },
  suv: { mass: 1550, maxSpeed: 34, reverseSpeed: 15, accel: 8.5, brake: 18, grip: 25, driftGrip: 7, steer: 0.57, health: 140, engine: { idle: 56, range: 140, rough: 0.35 } },
  /** A fast saloon: pulls away from everyday traffic, brakes and holds the road well. */
  sport: { mass: 1855, maxSpeed: 52, reverseSpeed: 20, accel: 15, brake: 25, grip: 32, driftGrip: 8, steer: 0.6, health: 140, engine: { idle: 52, range: 250, rough: 0.2, gears: 8, burble: 0.45, whine: 0.3, crackle: 0.4, loud: 1.15 } },
  /**
   * Sports and supercars. Each one's `drive` gives its own top speed, pull and grip from
   * its spec sheet, scaled like every car in the game: accel ≈ 1.8 × (100 km/h ÷ its 0–100
   * time), top speed ≈ 0.2 × its real top speed in km/h.
   */
  super: { mass: 1600, maxSpeed: 62, reverseSpeed: 22, accel: 16, brake: 27, grip: 34, driftGrip: 8.5, steer: 0.6, health: 125, engine: { idle: 55, range: 270, rough: 0.2, gears: 7, crackle: 0.5, loud: 1.25 } },
};

export function car(o: {
  id: string;
  category?: VehicleDef['category'];
  name: string;
  size: Size;
  /** Length, width, height, wheelbase (m). */
  dims: [number, number, number, number];
  colors: string[];
  weight: number;
  shape: BodyShape;
  face: CarFace;
  features?: string[];
  /** This model's own figures where they differ from its size's (top speed, pull, engine voice…). */
  drive?: Partial<(typeof DRIVE)[Size]>;
  /** The radio stations this model has on, when not its size's (`RADIO`). */
  radio?: string[];
  /** Its recorded engine (`ENGINE_SOUNDS` in `sounds.ts`), played over its engine voice's note. */
  recorded?: string;
  /** People it seats, the driver too, when not the usual (a two-seater). */
  seats?: number;
  /** Built to drift: how it slides (`DriftDef`). */
  drift?: DriftDef;
  /** A driving school's: how its learner drives (`LearnerDef`). */
  learner?: LearnerDef;
}): VehicleDef {
  const [length, width, height, wheelbase] = o.dims;
  const suv = o.shape.kind === 'suv';
  const drive = { ...DRIVE[o.size], ...o.drive };
  return {
    ...(o.category ? { category: o.category } : {}),
    id: o.id, name: o.name, seats: o.seats, length, width, ...drive, drift: o.drift, ...(o.learner ? { learner: o.learner } : {}), engine: { ...drive.engine, recorded: o.recorded },
    horn: pickBy(o.id, HORNS[o.size]), radio: o.radio ?? RADIO[o.size],
    colors: o.colors,
    trafficWeight: o.weight, parkedWeight: o.weight, driver: 'civilian', crew: [], siren: false,
    style: {
      cabinStart: 0.1, cabinEnd: 0.66, corner: suv ? 0.3 : 0.32, taper: 0.08, roof: 'body', glass: '#141c25', trim: '#18191c',
      height, wheelbase, shape: o.shape, face: o.face,
    },
    features: ['mirrors', ...(o.features ?? [])],
  };
}

const B = (c = 'body', cWidth = 0.25, quarter?: string): BodyShape['pillars'] => ({ b: C.black, c, cWidth, quarter });
/** The 5 Series body and face, shared by the everyday car and the M5. */
const BMW5_SHAPE: BodyShape = { kind: 'sedan', ground: 0.3, nose: 0.72, belt: 0.97, beltRise: 0.05, bonnet: 1.38, windscreen: 0.9, rearWindow: 0.75, deck: 0.82, tumblehome: 0.82, pillars: B('body', 0.28), chrome: true, lamps: { front: 0.72, rear: 0.92 } };
const BMW5_FACE: CarFace = {
  grille: { width: 0.32, height: 0.15, drop: 0.03, mesh: '#141518', frame: CHROME, bars: { dir: 'vertical', count: 5, color: CHROME }, split: 0.12 },
  intake: { width: 0.64, height: 0.1, color: MESH },
  lamps: { width: 0.25, height: 0.12, drl: 'c' },
  tails: { width: 0.24, height: 0.12 },
};

export const SOFIA_CARS: VehicleDef[] = [
  car({
    id: 'octavia', name: 'Škoda Octavia', size: 'mid', dims: [4.689, 1.829, 1.47, 2.686], weight: 10, recorded: 'octavia',
    colors: [C.white, C.white, C.white, C.silver, C.grey, C.black, C.blue, C.red],
    shape: { kind: 'liftback', ground: 0.3, nose: 0.72, belt: 0.96, beltRise: 0.05, bonnet: 1.05, windscreen: 0.85, rearWindow: 0.85, deck: 0.36, tumblehome: 0.84, pillars: B('body', 0.2, C.black), chrome: true, lamps: { front: 0.72, rear: 0.92 } },
    face: {
      grille: { width: 0.42, height: 0.2, mesh: MESH, frame: CHROME, bars: { dir: 'vertical', count: 9, color: CHROME }, taper: 0.86 },
      intake: { width: 0.5, height: 0.1, color: MESH },
      lamps: { width: 0.2, height: 0.09, drl: 'line' },
      tails: { width: 0.2, height: 0.1 },
    },
  }),
  car({
    id: 'corolla', name: 'Toyota Corolla', size: 'mid', radio: ['radio1', 'bgradio'], dims: [4.63, 1.78, 1.435, 2.7], weight: 8, recorded: 'cruze',
    colors: [C.white, C.white, C.pearl, C.silver, C.grey, C.black, C.red],
    shape: { kind: 'sedan', ground: 0.3, nose: 0.72, belt: 0.95, beltRise: 0.05, bonnet: 1.05, windscreen: 0.88, rearWindow: 0.72, deck: 0.72, tumblehome: 0.83, pillars: B('body', 0.22), chrome: true, lamps: { front: 0.72, rear: 0.9 } },
    face: {
      grille: { width: 0.32, height: 0.07, drop: 0.04, mesh: MESH },
      intake: { width: 0.62, height: 0.22, color: '#121315' },
      lamps: { width: 0.23, height: 0.08, drl: 'l' },
      tails: { width: 0.22, height: 0.09 },
    },
  }),
  car({
    id: 'golf', name: 'Volkswagen Golf', size: 'small', radio: ['nrj90s', 'city', 'maze'], dims: [4.22, 1.79, 1.465, 2.6], weight: 9, recorded: 'octavia',
    colors: [C.silver, C.silver, C.grey, C.graphite, C.black, C.white, C.navy, C.red],
    shape: { kind: 'hatch', ground: 0.3, nose: 0.72, belt: 0.98, beltRise: 0.06, bonnet: 1.0, windscreen: 0.75, rearWindow: 0.32, deck: 0, tumblehome: 0.83, pillars: B('body', 0.5), lamps: { front: 0.72, rear: 0.92 } },
    face: {
      grille: { width: 0.5, height: 0.09, drop: 0.03, mesh: MESH, frame: CHROME, bars: { dir: 'horizontal', count: 1, color: CHROME } },
      intake: { width: 0.45, height: 0.12, color: MESH },
      lamps: { width: 0.22, height: 0.12, drl: 'line' },
      tails: { width: 0.2, height: 0.12 },
    },
  }),
  car({
    id: 'cclass', name: 'Mercedes-Benz C-Class', size: 'premium', dims: [4.686, 1.81, 1.442, 2.84], weight: 6, recorded: 'z370',
    colors: [C.black, C.black, C.black, C.silver, C.grey, C.white, C.navy],
    shape: { kind: 'sedan', ground: 0.3, nose: 0.72, belt: 0.95, beltRise: 0.05, bonnet: 1.25, windscreen: 0.85, rearWindow: 0.72, deck: 0.75, tumblehome: 0.82, pillars: B('body', 0.25), chrome: true, lamps: { front: 0.72, rear: 0.9 } },
    face: {
      grille: { width: 0.42, height: 0.24, mesh: '#1b1d21', frame: CHROME, bars: { dir: 'horizontal', count: 2, color: CHROME }, taper: 0.92 },
      intake: { width: 0.6, height: 0.1, color: MESH },
      lamps: { width: 0.22, height: 0.1, drl: 'line' },
      tails: { width: 0.25, height: 0.12 },
    },
  }),
  car({
    id: 'bmw3', name: 'BMW 3 Series', size: 'premium', radio: ['veronika', 'nrj'], dims: [4.624, 1.811, 1.429, 2.81], weight: 6, recorded: 'e30',
    colors: [C.black, C.black, C.black, C.white, C.grey, C.blue, C.silver],
    shape: { kind: 'sedan', ground: 0.29, nose: 0.7, belt: 0.95, beltRise: 0.05, bonnet: 1.3, windscreen: 0.85, rearWindow: 0.7, deck: 0.75, tumblehome: 0.82, pillars: B('body', 0.26), chrome: true, lamps: { front: 0.7, rear: 0.9 } },
    face: {
      grille: { width: 0.3, height: 0.13, drop: 0.03, mesh: '#141518', frame: CHROME, bars: { dir: 'vertical', count: 4, color: CHROME }, split: 0.12 },
      intake: { width: 0.62, height: 0.1, color: MESH },
      lamps: { width: 0.25, height: 0.1, drl: 'c' },
      tails: { width: 0.24, height: 0.1 },
    },
  }),
  car({
    id: 'passat', name: 'Volkswagen Passat Variant', size: 'mid', radio: ['radio1rock', 'veselinaretro'], dims: [4.771, 1.82, 1.517, 2.712], weight: 7, recorded: 'octavia',
    colors: [C.black, C.black, C.black, C.silver, C.grey, C.white, C.navy, C.brown],
    shape: { kind: 'estate', ground: 0.3, nose: 0.75, belt: 0.97, beltRise: 0.05, bonnet: 1.1, windscreen: 0.85, rearWindow: 0.18, deck: 0, tumblehome: 0.84, pillars: B('body', 0.25, C.black), chrome: true, lamps: { front: 0.75, rear: 0.95 } },
    face: {
      grille: { width: 0.55, height: 0.12, drop: 0.03, mesh: '#1b1d21', frame: CHROME, bars: { dir: 'horizontal', count: 3, color: CHROME } },
      intake: { width: 0.5, height: 0.1, color: MESH },
      lamps: { width: 0.2, height: 0.12, drl: 'line' },
      tails: { width: 0.2, height: 0.12 },
    },
    features: ['roofRails'],
  }),
  car({
    id: 'eclass', name: 'Mercedes-Benz E-Class', size: 'premium', dims: [4.868, 1.854, 1.47, 2.874], weight: 5, recorded: 'z370',
    colors: [C.black, C.black, C.black, C.silver, C.graphite, C.white],
    shape: { kind: 'sedan', ground: 0.3, nose: 0.74, belt: 0.97, beltRise: 0.05, bonnet: 1.32, windscreen: 0.88, rearWindow: 0.75, deck: 0.82, tumblehome: 0.82, pillars: B('body', 0.27), chrome: true, lamps: { front: 0.73, rear: 0.92 } },
    face: {
      grille: { width: 0.4, height: 0.26, mesh: '#1b1d21', frame: CHROME, bars: { dir: 'horizontal', count: 3, color: CHROME }, taper: 0.9 },
      intake: { width: 0.62, height: 0.1, color: MESH },
      lamps: { width: 0.22, height: 0.12, drl: 'line' },
      tails: { width: 0.24, height: 0.12 },
    },
  }),
  car({
    // the newlyweds' car, at the head of a wedding (`CONVOYS`)
    id: 'weddingcar', name: 'Сватбена кола', size: 'premium', dims: [4.868, 1.854, 1.47, 2.874], weight: 0, recorded: 'z370',
    colors: [C.white],
    shape: { kind: 'sedan', ground: 0.3, nose: 0.74, belt: 0.97, beltRise: 0.05, bonnet: 1.32, windscreen: 0.88, rearWindow: 0.75, deck: 0.82, tumblehome: 0.82, pillars: B('body', 0.27), chrome: true, lamps: { front: 0.73, rear: 0.92 } },
    face: {
      grille: { width: 0.4, height: 0.26, mesh: '#1b1d21', frame: CHROME, bars: { dir: 'horizontal', count: 3, color: CHROME }, taper: 0.9 },
      intake: { width: 0.62, height: 0.1, color: MESH },
      lamps: { width: 0.22, height: 0.12, drl: 'line' },
      tails: { width: 0.24, height: 0.12 },
    },
    features: ['weddingRibbon'],
  }),
  car({
    id: 'a4', name: 'Audi A4', size: 'premium', dims: [4.703, 1.826, 1.427, 2.808], weight: 5, recorded: 'octavia',
    colors: [C.black, C.black, C.black, C.silver, C.grey, C.white, C.blue],
    shape: { kind: 'sedan', ground: 0.29, nose: 0.72, belt: 0.95, beltRise: 0.05, bonnet: 1.25, windscreen: 0.9, rearWindow: 0.72, deck: 0.75, tumblehome: 0.82, pillars: B('body', 0.25), chrome: true, lamps: { front: 0.72, rear: 0.9 } },
    face: {
      // the single-frame grille runs from the bonnet down into the bumper
      grille: { width: 0.4, height: 0.32, drop: 0.15, mesh: MESH, frame: CHROME, bars: { dir: 'horizontal', count: 6, color: '#3a3d42' }, taper: 0.82 },
      lamps: { width: 0.23, height: 0.09, drl: 'l' },
      tails: { width: 0.22, height: 0.1 },
    },
  }),
  car({
    id: 'yaris', name: 'Toyota Yaris', size: 'small', dims: [3.945, 1.72, 1.5, 2.53], weight: 5, recorded: 'cruze',
    colors: [C.white, C.white, C.white, C.silver, C.red, C.grey, C.black],
    shape: { kind: 'hatch', ground: 0.28, nose: 0.7, belt: 0.98, beltRise: 0.07, bonnet: 0.82, windscreen: 0.8, rearWindow: 0.25, deck: 0, tumblehome: 0.84, pillars: B('body', 0.38), lamps: { front: 0.72, rear: 0.95 } },
    face: {
      grille: { width: 0.3, height: 0.06, drop: 0.04, mesh: MESH },
      intake: { width: 0.56, height: 0.2, color: '#121315' },
      lamps: { width: 0.25, height: 0.1, drl: 'line' },
      tails: { width: 0.2, height: 0.1 },
    },
  }),
  car({
    // a small hatchback of a driving school, its board on the roof: a learner drives it (`LEARNER`)
    id: 'learner', name: 'Учебна кола', size: 'small', dims: [3.945, 1.72, 1.5, 2.53], weight: 3, learner: LEARNER, recorded: 'cruze',
    colors: [C.white, C.white, C.red],
    shape: { kind: 'hatch', ground: 0.28, nose: 0.7, belt: 0.98, beltRise: 0.07, bonnet: 0.82, windscreen: 0.8, rearWindow: 0.25, deck: 0, tumblehome: 0.84, pillars: B('body', 0.38), lamps: { front: 0.72, rear: 0.95 } },
    face: {
      grille: { width: 0.3, height: 0.06, drop: 0.04, mesh: MESH },
      intake: { width: 0.56, height: 0.2, color: '#121315' },
      lamps: { width: 0.25, height: 0.1, drl: 'line' },
      tails: { width: 0.2, height: 0.1 },
    },
    features: ['schoolBoard', 'wrongIndicator'],
  }),
  car({
    id: 'clio', name: 'Renault Clio', size: 'small', dims: [4.05, 1.798, 1.44, 2.583], weight: 4, recorded: 'cruze',
    colors: [C.white, C.white, C.white, C.red, C.grey, C.blue, C.black],
    shape: { kind: 'hatch', ground: 0.28, nose: 0.7, belt: 0.96, beltRise: 0.07, bonnet: 0.95, windscreen: 0.78, rearWindow: 0.35, deck: 0, tumblehome: 0.82, pillars: B('body', 0.42), lamps: { front: 0.7, rear: 0.9 } },
    face: {
      grille: { width: 0.48, height: 0.14, mesh: MESH, bars: { dir: 'horizontal', count: 1, color: CHROME } },
      intake: { width: 0.4, height: 0.1, color: MESH },
      lamps: { width: 0.24, height: 0.1, drl: 'c' },
      tails: { width: 0.22, height: 0.12 },
    },
  }),
  car({
    id: 'tucson', name: 'Hyundai Tucson', size: 'suv', dims: [4.5, 1.865, 1.65, 2.68], weight: 4, recorded: 'cruze',
    colors: [C.silver, C.silver, C.grey, C.graphite, C.white, C.black, C.green],
    shape: { kind: 'suv', ground: 0.33, nose: 0.86, belt: 1.02, beltRise: 0.1, bonnet: 1.05, windscreen: 0.82, rearWindow: 0.3, deck: 0, tumblehome: 0.84, pillars: B('body', 0.3, C.black), chrome: true, lamps: { front: 0.78, rear: 1.0 } },
    face: {
      // the wide jewel grille hides the running lights; the main beams sit low
      grille: { width: 0.8, height: 0.3, drop: 0.12, mesh: '#24272c', bars: { dir: 'vertical', count: 10, color: '#4a4e54' }, taper: 0.9 },
      lamps: { width: 0.12, height: 0.06, drl: 'line' },
      tails: { width: 0.18, height: 0.1, bar: true },
    },
    features: ['cladding', 'roofRails', 'alloys'],
  }),
  car({
    id: 'bmw5', name: 'BMW 5 Series', size: 'premium', radio: ['veronika'], dims: [4.899, 1.86, 1.464, 2.968], weight: 3, recorded: 'z370',
    colors: [C.black, C.black, C.black, C.grey, C.white, C.navy, C.silver],
    shape: BMW5_SHAPE,
    face: BMW5_FACE,
  }),
  car({
    // The player's car where a new game starts (WORLD_CONFIG.starterVehicle): one of a kind,
    // never in traffic. F90: 4966 × 1903 × 1469 mm, wheelbase 2982 mm; Marina Bay blue.
    id: 'm5', name: 'BMW M5', size: 'sport', dims: [4.966, 1.903, 1.469, 2.982], weight: 0, recorded: 'f488',
    colors: ['#1d4f93'],
    shape: { ...BMW5_SHAPE, ground: 0.26, chrome: false, pillars: B(C.black, 0.28) },
    face: { ...BMW5_FACE, grille: { ...BMW5_FACE.grille, frame: C.black, bars: { dir: 'vertical', count: 5, color: '#2a2c30' } }, intake: { width: 0.72, height: 0.13, color: MESH } },
    features: ['alloys'],
  }),
  car({
    id: 'sportage', name: 'Kia Sportage', size: 'suv', dims: [4.48, 1.855, 1.635, 2.67], weight: 4, recorded: 'octavia',
    colors: [C.white, C.white, C.white, C.silver, C.grey, C.black, C.red],
    shape: { kind: 'suv', ground: 0.33, nose: 0.85, belt: 1.0, beltRise: 0.1, bonnet: 1.0, windscreen: 0.9, rearWindow: 0.35, deck: 0, tumblehome: 0.83, pillars: B('body', 0.35), lamps: { front: 0.86, rear: 1.0 } },
    face: {
      // the pinched "tiger nose" grille, lamps swept up toward the windscreen
      grille: { width: 0.38, height: 0.14, mesh: MESH, frame: CHROME, taper: 0.72 },
      intake: { width: 0.6, height: 0.14, color: MESH },
      lamps: { width: 0.23, height: 0.12, drl: 'l' },
      tails: { width: 0.2, height: 0.1, bar: true },
    },
    features: ['cladding', 'alloys'],
  }),
  car({
    id: 'qashqai', name: 'Nissan Qashqai', size: 'suv', dims: [4.377, 1.806, 1.59, 2.646], weight: 4, recorded: 'cruze',
    colors: [C.silver, C.silver, C.grey, C.graphite, C.white, C.black, C.red],
    shape: { kind: 'suv', ground: 0.31, nose: 0.8, belt: 0.98, beltRise: 0.08, bonnet: 1.05, windscreen: 0.85, rearWindow: 0.35, deck: 0, tumblehome: 0.84, pillars: B('body', 0.3, C.black), chrome: true, lamps: { front: 0.78, rear: 0.98 } },
    face: {
      // a V-shaped grille framed in chrome between boomerang lamps
      grille: { width: 0.4, height: 0.2, mesh: MESH, frame: CHROME, taper: 0.55 },
      intake: { width: 0.55, height: 0.1, color: MESH },
      lamps: { width: 0.24, height: 0.1, drl: 'l' },
      tails: { width: 0.22, height: 0.1 },
    },
    features: ['cladding', 'roofRails', 'alloys'],
  }),
  car({
    id: 'duster', name: 'Dacia Duster', size: 'suv', radio: ['bgradio', 'tram'], dims: [4.341, 1.804, 1.69, 2.676], weight: 5, recorded: 'octavia',
    colors: [C.white, C.white, C.white, C.grey, C.brown, C.blue, C.black],
    shape: { kind: 'suv', ground: 0.34, nose: 0.9, belt: 1.05, beltRise: 0.04, bonnet: 1.1, windscreen: 0.75, rearWindow: 0.2, deck: 0, tumblehome: 0.85, pillars: B('body', 0.3, C.black), lamps: { front: 0.84, rear: 1.02 } },
    face: {
      grille: { width: 0.5, height: 0.16, mesh: '#202226', frame: CHROME, bars: { dir: 'horizontal', count: 2, color: CHROME } },
      intake: { width: 0.5, height: 0.12, color: MESH },
      lamps: { width: 0.24, height: 0.12, drl: 'l' },
      tails: { width: 0.2, height: 0.14 },
    },
    features: ['cladding', 'roofRails', 'skidPlate'],
  }),
  // ---- sports and supercars: rare in traffic, sold at Пламен's (shops.ts) ----
  car({
    // G82 M4 Competition: 4794 × 1887 × 1393 mm, wheelbase 2857 mm; 0–100 in 3.9 s, 290 km/h. Twin-turbo straight six.
    id: 'm4', name: 'BMW M4 Competition', size: 'super', radio: ['veronika', 'maze'], dims: [4.794, 1.887, 1.393, 2.857], weight: 0.6, recorded: 's2000',
    colors: ['#13584c', '#13584c', '#e6c200', '#7c8186', C.black, C.white, '#9b1b21'],
    shape: { kind: 'coupe', ground: 0.24, nose: 0.7, belt: 0.95, beltRise: 0.05, bonnet: 1.42, windscreen: 0.92, rearWindow: 0.82, deck: 0.6, tumblehome: 0.79, pillars: B('body', 0.3, C.black), lamps: { front: 0.71, rear: 0.9 }, wheel: 0.35 },
    face: {
      // the tall twin kidneys reach down into the bumper
      grille: { width: 0.34, height: 0.36, drop: 0.14, mesh: '#121315', frame: '#1c1d20', bars: { dir: 'horizontal', count: 6, color: '#2c2e32' }, split: 0.08, taper: 0.92 },
      intake: { width: 0.8, height: 0.1, color: MESH },
      lamps: { width: 0.22, height: 0.08, drl: 'l' },
      tails: { width: 0.22, height: 0.08 },
    },
    features: ['alloys', 'ducktail', 'quadPipes', 'diffuser', 'splitter'],
    drive: { mass: 1725, maxSpeed: 58, accel: 12.8, grip: 33, engine: { idle: 58, range: 270, rough: 0.2, gears: 8, whine: 0.45, crackle: 0.55, loud: 1.2 } },
  }),
  car({
    // S550 Mustang GT 5.0: 4789 × 1916 × 1381 mm, wheelbase 2720 mm; 0–100 in 4.6 s, 250 km/h. The cross-plane V8 rumble.
    id: 'mustang', name: 'Ford Mustang GT', size: 'super', radio: ['radio1rock', 'longroad'], dims: [4.789, 1.916, 1.381, 2.72], weight: 0.5, recorded: 'camaro',
    colors: ['#b3141d', '#b3141d', '#2a6fd0', C.black, C.white, '#1d3f7a', C.grey],
    shape: { kind: 'coupe', ground: 0.25, nose: 0.74, belt: 0.98, beltRise: 0.05, bonnet: 1.72, windscreen: 0.82, rearWindow: 1.05, deck: 0.34, tumblehome: 0.8, pillars: B('body', 0.45, C.black), lamps: { front: 0.76, rear: 0.9 }, wheel: 0.35 },
    face: {
      // the shark-nose trapezoid grille between slim lamps
      grille: { width: 0.5, height: 0.24, drop: 0.1, mesh: '#141518', frame: '#202226', taper: 0.84 },
      intake: { width: 0.7, height: 0.08, color: MESH },
      lamps: { width: 0.21, height: 0.08, drl: 'line' },
      tails: { width: 0.2, height: 0.12 },
    },
    features: ['alloys', 'ducktail', 'quadPipes', 'hoodVents'],
    drive: { mass: 1740, maxSpeed: 50, accel: 10.9, grip: 31, driftGrip: 7.6, engine: { idle: 40, range: 200, rough: 0.4, gears: 6, burble: 1, crackle: 0.7, loud: 1.4 } },
  }),
  car({
    // RS 6 Avant (C8): 4995 × 1951 × 1460 mm, wheelbase 2929 mm; 0–100 in 3.6 s, 305 km/h. Nardo grey, the one people know.
    id: 'rs6', name: 'Audi RS 6 Avant', size: 'super', radio: ['maze'], dims: [4.995, 1.951, 1.46, 2.929], weight: 0.8, recorded: 'cayenne',
    colors: ['#8f9396', '#8f9396', '#8f9396', C.black, '#4c4f52', C.white, '#1d2b4a'],
    shape: { kind: 'estate', ground: 0.27, nose: 0.74, belt: 0.98, beltRise: 0.05, bonnet: 1.35, windscreen: 0.9, rearWindow: 0.22, deck: 0, tumblehome: 0.81, pillars: B('body', 0.25, C.black), lamps: { front: 0.74, rear: 0.95 }, wheel: 0.36 },
    face: {
      // the big black honeycomb single-frame grille, no chrome
      grille: { width: 0.5, height: 0.32, drop: 0.15, mesh: '#101113', frame: '#18191c', taper: 0.84 },
      intake: { width: 0.88, height: 0.1, color: MESH },
      lamps: { width: 0.22, height: 0.08, drl: 'line' },
      tails: { width: 0.2, height: 0.09, bar: true },
    },
    features: ['alloys', 'roofRails', 'twinPipes', 'diffuser'],
    drive: { mass: 2075, maxSpeed: 61, accel: 13.9, grip: 33, health: 150, engine: { idle: 46, range: 230, rough: 0.3, gears: 8, burble: 0.7, whine: 0.35, crackle: 0.6, loud: 1.25 } },
  }),
  car({
    // R35 GT-R: 4710 × 1895 × 1370 mm, wheelbase 2780 mm; 0–100 in 2.8 s, 315 km/h. Twin-turbo V6, all-wheel drive.
    id: 'gtr', name: 'Nissan GT-R', size: 'super', radio: ['broken'], dims: [4.71, 1.895, 1.37, 2.78], weight: 0.3, recorded: 'z370',
    colors: [C.pearl, C.pearl, '#4a4e52', '#1f4fa0', C.black, '#8e1c22'],
    shape: { kind: 'coupe', ground: 0.24, nose: 0.72, belt: 0.94, beltRise: 0.05, bonnet: 1.45, windscreen: 0.9, rearWindow: 0.82, deck: 0.55, tumblehome: 0.78, pillars: B('body', 0.36), lamps: { front: 0.74, rear: 0.94 }, wheel: 0.35 },
    face: {
      // the chrome-framed V-motion grille, boomerang lamps
      grille: { width: 0.38, height: 0.22, drop: 0.14, mesh: '#141518', frame: CHROME, taper: 0.66 },
      intake: { width: 0.84, height: 0.09, color: MESH },
      lamps: { width: 0.25, height: 0.1, drl: 'l' },
      // four round tail lamps
      tails: { width: 0.13, height: 0.13 },
    },
    features: ['alloys', 'lowWing', 'quadPipes', 'hoodVents', 'diffuser'],
    drive: { mass: 1750, maxSpeed: 63, accel: 17.9, grip: 35, driftGrip: 9, engine: { idle: 56, range: 260, rough: 0.25, gears: 6, whine: 0.8, crackle: 0.3, loud: 1.2 } },
  }),
  car({
    // C190 AMG GT R: 4551 × 2007 × 1284 mm, wheelbase 2630 mm; 0–100 in 3.6 s, 318 km/h. Hot-vee V8, the cabin far back.
    id: 'amggt', name: 'Mercedes-AMG GT R', size: 'super', seats: 2, dims: [4.551, 2.007, 1.284, 2.63], weight: 0.3, recorded: 'c7',
    colors: ['#3f5b2a', '#3f5b2a', C.silver, C.black, C.white, '#9b1b21'],
    shape: { kind: 'coupe', ground: 0.22, nose: 0.66, belt: 0.9, beltRise: 0.04, bonnet: 1.9, windscreen: 0.82, rearWindow: 0.92, deck: 0.22, tumblehome: 0.74, pillars: B('body', 0.32, C.black), corner: 0.46, lamps: { front: 0.7, rear: 0.86 }, wheel: 0.355 },
    face: {
      // the upright-slatted Panamericana grille
      grille: { width: 0.42, height: 0.26, drop: 0.12, mesh: '#101113', frame: '#2a2c30', bars: { dir: 'vertical', count: 13, color: CHROME }, taper: 0.86 },
      intake: { width: 0.88, height: 0.13, color: MESH },
      lamps: { width: 0.2, height: 0.07, drl: 'line' },
      tails: { width: 0.22, height: 0.06 },
    },
    features: ['alloys', 'wing', 'centrePipes', 'hoodVents', 'diffuser', 'splitter'],
    drive: { mass: 1630, maxSpeed: 64, accel: 13.9, grip: 36, engine: { idle: 44, range: 240, rough: 0.35, gears: 7, burble: 0.85, whine: 0.3, crackle: 1, loud: 1.4 } },
  }),
  car({
    // 992 911 Turbo S: 4535 × 1900 × 1303 mm, wheelbase 2450 mm; 0–100 in 2.7 s, 330 km/h. Flat six behind the rear axle.
    id: 'p911', name: 'Porsche 911 Turbo S', size: 'super', dims: [4.535, 1.9, 1.303, 2.45], weight: 0.5, recorded: 'p911sc',
    colors: [C.silver, C.silver, C.black, C.white, '#b3141d', '#2a7fc9', '#e3c021'],
    shape: { kind: 'coupe', ground: 0.22, nose: 0.62, belt: 0.88, beltRise: 0.04, bonnet: 1.22, windscreen: 0.88, rearWindow: 1.12, deck: 0.26, tumblehome: 0.72, pillars: B('body', 0.42, C.black), corner: 0.48, lamps: { front: 0.7, rear: 0.84 }, wheel: 0.35 },
    face: {
      // no grille up top (the engine is at the back): three big intakes in the bumper, round lamps
      grille: { width: 0.3, height: 0.1, drop: 0.3, mesh: '#121315' },
      intake: { width: 0.9, height: 0.12, color: MESH },
      lamps: { width: 0.17, height: 0.15, drl: 'line' },
      tails: { width: 0.12, height: 0.05, bar: true },
    },
    features: ['alloys', 'ducktail', 'twinPipes', 'diffuser'],
    drive: { mass: 1640, maxSpeed: 66, accel: 18.5, grip: 36, driftGrip: 8.8, engine: { idle: 62, range: 290, rough: 0.16, gears: 8, whine: 0.55, crackle: 0.35, loud: 1.25 } },
  }),
  car({
    // Huracán EVO: 4520 × 1933 × 1165 mm, wheelbase 2620 mm; 0–100 in 2.9 s, 325 km/h. A V10 that screams to 8500 rpm, behind the seats.
    id: 'huracan', name: 'Lamborghini Huracán EVO', size: 'super', radio: ['maze'], seats: 2, dims: [4.52, 1.933, 1.165, 2.62], weight: 0.2, recorded: 'testarossa',
    colors: ['#5fb31f', '#5fb31f', '#f2b705', C.white, C.black, C.grey, '#2e5288'],
    shape: { kind: 'coupe', ground: 0.17, nose: 0.55, belt: 0.82, beltRise: 0.08, bonnet: 1.05, windscreen: 1.05, rearWindow: 0.62, deck: 0.82, tumblehome: 0.7, pillars: B('body', 0.42, C.black), corner: 0.44, lamps: { front: 0.64, rear: 0.78 }, wheel: 0.35 },
    face: {
      // a low wedge: slim Y lamps, the grille is the big intakes below them
      grille: { width: 0.3, height: 0.12, drop: 0.24, mesh: '#101113' },
      intake: { width: 0.92, height: 0.15, color: MESH },
      lamps: { width: 0.2, height: 0.05, drl: 'l' },
      tails: { width: 0.18, height: 0.05 },
    },
    features: ['alloys', 'sideIntakes', 'highPipes', 'diffuser', 'splitter'],
    drive: { mass: 1422, maxSpeed: 65, accel: 17.3, grip: 36, driftGrip: 9, health: 115, engine: { idle: 68, range: 360, rough: 0.14, gears: 7, crackle: 0.85, loud: 1.45 } },
  }),
  car({
    // The drift car (it stood beside every player, `starterVehicle.beside`, until the bumper car):
    // one of a kind, never in traffic nor sold. S15 Spec-R: 4445 × 1695 × 1285 mm, wheelbase 2525 mm, a turbo four
    // built up for drifting: a big angle kit (`steer`), loose on the throttle (`drift`).
    id: 's15drift', name: 'Nissan Silvia S15 за дрифт', size: 'super', radio: ['broken'], dims: [4.445, 1.695, 1.285, 2.525], weight: 0, recorded: 's2000',
    colors: ['#e0115f'],
    shape: { kind: 'coupe', ground: 0.2, nose: 0.66, belt: 0.92, beltRise: 0.05, bonnet: 1.3, windscreen: 0.9, rearWindow: 0.9, deck: 0.5, tumblehome: 0.8, pillars: B('body', 0.3, C.black), corner: 0.4, lamps: { front: 0.7, rear: 0.88 }, wheel: 0.34 },
    face: {
      // slim swept lamps over a wide open mouth
      grille: { width: 0.3, height: 0.08, drop: 0.1, mesh: '#121315' },
      intake: { width: 0.78, height: 0.15, color: MESH },
      lamps: { width: 0.24, height: 0.07, drl: 'line' },
      tails: { width: 0.24, height: 0.08 },
    },
    features: ['alloys', 'wing', 'splitter', 'diffuser', 'twinPipes', 'hoodVents'],
    drive: { mass: 1250, maxSpeed: 50, accel: 13.5, grip: 30, driftGrip: 6, steer: 0.72, health: 120, engine: { idle: 64, range: 290, rough: 0.25, gears: 6, whine: 0.8, crackle: 1, loud: 1.35 } },
    drift: {
      cg: 0.47, inertia: 0.21, height: 0.45, gripFront: 3.4, gripRear: 3.1, slide: 0.3, peak: 0.2, drive: 1.1, brakeRear: 0.3,
      spun: 0.2, yawDamp: 1.1, maxYaw: 3.2, lock: 0.85, rate: 5.5, assist: 1.3, assistFrom: 0.08,
    },
  }),
  car({
    // The story's own prototype (Act 1, chapter 2: docs/tasks/story.md), an invented one with no
    // badge and no grille: a wedge of flat bare steel, one straight line from the nose over the
    // cab to a covered bed. Electric, so it hums. 5250 × 2030 × 1720 mm, wheelbase 3400 mm, 2.7 t:
    // just what a tow truck's bed takes (`TOWING.fits`). Never met in the streets (`weight: 0`):
    // a mission puts it in the world.
    id: 'cyberdrag', name: 'СайбърДраг', size: 'suv', dims: [5.25, 2.03, 1.72, 3.4], weight: 0,
    colors: ['#b4b9bf'],
    shape: { kind: 'sedan', ground: 0.46, nose: 1.08, belt: 1.3, beltRise: 0.02, bonnet: 1.2, windscreen: 1.2, rearWindow: 1.35, deck: 1.2, tumblehome: 0.88, pillars: B('body', 0.5), corner: 0.06, lamps: { front: 1.12, rear: 1.22 }, wheel: 0.46 },
    face: {
      grille: { width: 0.04, height: 0.02, mesh: '#b4b9bf' },
      lamps: { width: 0.46, height: 0.03, drl: 'line' },
      tails: { width: 0.45, height: 0.04, bar: true },
    },
    drive: { mass: 2700, maxSpeed: 46, accel: 13, brake: 20, health: 220, engine: { idle: 40, range: 120, rough: 0.02, whine: 1, loud: 0.7 } },
  }),
];
