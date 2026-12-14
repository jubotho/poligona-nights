import type { BodyShape, CarFace, VehicleDef } from './vehicles';

/**
 * SOFIA'S EVERYDAY CARS — the makes and models most driven in Sofia, each in its most
 * common generation, with real dimensions and wheelbase from the spec sheets, the
 * body and face that tell the model apart (no badges), and its usual colours (the
 * most common one listed several times). Traffic and parking pick them by `weight`.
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

type Size = 'small' | 'mid' | 'premium' | 'suv' | 'sport';
/** How each size of car drives and sounds. */
const DRIVE: Record<Size, Pick<VehicleDef, 'mass' | 'maxSpeed' | 'reverseSpeed' | 'accel' | 'brake' | 'grip' | 'driftGrip' | 'steer' | 'health' | 'engine'>> = {
  small: { mass: 1100, maxSpeed: 33, reverseSpeed: 8, accel: 8, brake: 17, grip: 24, driftGrip: 6.8, steer: 0.6, health: 100, engine: { idle: 60, range: 150, rough: 0.4 } },
  mid: { mass: 1350, maxSpeed: 36, reverseSpeed: 9, accel: 9, brake: 18, grip: 25, driftGrip: 7, steer: 0.58, health: 115, engine: { idle: 56, range: 150, rough: 0.3 } },
  premium: { mass: 1650, maxSpeed: 41, reverseSpeed: 9, accel: 10.5, brake: 20, grip: 27, driftGrip: 7.2, steer: 0.56, health: 130, engine: { idle: 52, range: 165, rough: 0.18 } },
  suv: { mass: 1550, maxSpeed: 34, reverseSpeed: 9, accel: 8.5, brake: 18, grip: 25, driftGrip: 7, steer: 0.57, health: 140, engine: { idle: 56, range: 140, rough: 0.35 } },
  /** The fastest in the game: pulls away from everything, brakes and holds the road best. */
  sport: { mass: 1855, maxSpeed: 52, reverseSpeed: 10, accel: 15, brake: 25, grip: 32, driftGrip: 8, steer: 0.6, health: 140, engine: { idle: 70, range: 260, rough: 0.12 } },
};

function car(o: {
  id: string;
  name: string;
  size: Size;
  /** Length, width, height, wheelbase (m). */
  dims: [number, number, number, number];
  colors: string[];
  weight: number;
  shape: BodyShape;
  face: CarFace;
  features?: string[];
}): VehicleDef {
  const [length, width, height, wheelbase] = o.dims;
  const suv = o.shape.kind === 'suv';
  return {
    id: o.id, name: o.name, length, width, ...DRIVE[o.size],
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
    id: 'octavia', name: 'Škoda Octavia', size: 'mid', dims: [4.689, 1.829, 1.47, 2.686], weight: 10,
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
    id: 'corolla', name: 'Toyota Corolla', size: 'mid', dims: [4.63, 1.78, 1.435, 2.7], weight: 8,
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
    id: 'golf', name: 'Volkswagen Golf', size: 'small', dims: [4.22, 1.79, 1.465, 2.6], weight: 9,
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
    id: 'cclass', name: 'Mercedes-Benz C-Class', size: 'premium', dims: [4.686, 1.81, 1.442, 2.84], weight: 6,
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
    id: 'bmw3', name: 'BMW 3 Series', size: 'premium', dims: [4.624, 1.811, 1.429, 2.81], weight: 6,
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
    id: 'passat', name: 'Volkswagen Passat Variant', size: 'mid', dims: [4.771, 1.82, 1.517, 2.712], weight: 7,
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
    id: 'eclass', name: 'Mercedes-Benz E-Class', size: 'premium', dims: [4.868, 1.854, 1.47, 2.874], weight: 5,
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
    id: 'a4', name: 'Audi A4', size: 'premium', dims: [4.703, 1.826, 1.427, 2.808], weight: 5,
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
    id: 'yaris', name: 'Toyota Yaris', size: 'small', dims: [3.945, 1.72, 1.5, 2.53], weight: 5,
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
    id: 'clio', name: 'Renault Clio', size: 'small', dims: [4.05, 1.798, 1.44, 2.583], weight: 4,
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
    id: 'tucson', name: 'Hyundai Tucson', size: 'suv', dims: [4.5, 1.865, 1.65, 2.68], weight: 4,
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
    id: 'bmw5', name: 'BMW 5 Series', size: 'premium', dims: [4.899, 1.86, 1.464, 2.968], weight: 3,
    colors: [C.black, C.black, C.black, C.grey, C.white, C.navy, C.silver],
    shape: BMW5_SHAPE,
    face: BMW5_FACE,
  }),
  car({
    // The player's car where a new game starts (WORLD_CONFIG.starterVehicle): one of a kind,
    // never in traffic. F90: 4966 × 1903 × 1469 mm, wheelbase 2982 mm; Marina Bay blue.
    id: 'm5', name: 'BMW M5', size: 'sport', dims: [4.966, 1.903, 1.469, 2.982], weight: 0,
    colors: ['#1d4f93'],
    shape: { ...BMW5_SHAPE, ground: 0.26, chrome: false, pillars: B(C.black, 0.28) },
    face: { ...BMW5_FACE, grille: { ...BMW5_FACE.grille, frame: C.black, bars: { dir: 'vertical', count: 5, color: '#2a2c30' } }, intake: { width: 0.72, height: 0.13, color: MESH } },
    features: ['alloys'],
  }),
  car({
    id: 'sportage', name: 'Kia Sportage', size: 'suv', dims: [4.48, 1.855, 1.635, 2.67], weight: 4,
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
    id: 'qashqai', name: 'Nissan Qashqai', size: 'suv', dims: [4.377, 1.806, 1.59, 2.646], weight: 4,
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
    id: 'duster', name: 'Dacia Duster', size: 'suv', dims: [4.341, 1.804, 1.69, 2.676], weight: 5,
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
];
