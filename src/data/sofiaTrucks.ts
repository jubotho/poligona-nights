import type { RoadClass } from '../world/OsmParser';
import type { BodyShape, CarFace, EngineVoice, VehicleDef } from './vehicles';

/**
 * SOFIA'S WORKING VEHICLES — the vans that deliver, the box lorries of the shops and
 * now and then an articulated lorry (a tractor unit and its trailer: `tows` / `towed`),
 * from their spec sheets: real dimensions, wheelbase and axles, the cab and the face
 * that tell the make apart (no badges), the usual colours. Lorries keep to the big
 * roads (`roads`). To add one: one `heavy({...})` entry. Measurements in metres.
 */

const WHITE = '#eceeef';
const SILVER = '#b1b6bb';
const GREY = '#6e7378';
const BLACK = '#15171a';
const CHROME = '#c9ccd0';
const MESH = '#16181b';

/** The roads lorries keep to: an articulated one only the big ones. */
const LORRY_ROADS: RoadClass[] = ['trunk', 'primary', 'secondary', 'tertiary', 'link'];
const ARTIC_ROADS: RoadClass[] = ['trunk', 'primary', 'secondary', 'link'];

type Kind = 'van' | 'truck' | 'tractor' | 'trailer' | 'bus' | 'busRear';
/** How each kind drives and sounds (a diesel each, a lorry's many gears). */
const DRIVE: Record<Kind, Pick<VehicleDef, 'mass' | 'maxSpeed' | 'reverseSpeed' | 'accel' | 'brake' | 'grip' | 'driftGrip' | 'steer' | 'health' | 'seats'> & { engine: EngineVoice }> = {
  van: { seats: 3, mass: 2300, maxSpeed: 30, reverseSpeed: 11, accel: 6.2, brake: 14, grip: 21, driftGrip: 6, steer: 0.52, health: 190, engine: { idle: 44, range: 110, rough: 0.7, gears: 6, recorded: 'ramdiesel' } },
  truck: { seats: 2, mass: 9000, maxSpeed: 24, reverseSpeed: 7, accel: 4.4, brake: 11, grip: 18, driftGrip: 5.5, steer: 0.5, health: 280, engine: { idle: 34, range: 90, rough: 0.8, gears: 9, loud: 1.2, recorded: 'volvof6' } },
  tractor: { seats: 2, mass: 8000, maxSpeed: 23, reverseSpeed: 7, accel: 3.8, brake: 10, grip: 18, driftGrip: 5.5, steer: 0.5, health: 300, engine: { idle: 30, range: 85, rough: 0.75, gears: 12, burble: 0.2, loud: 1.3, recorded: 'volvof6' } },
  trailer: { seats: 0, mass: 9000, maxSpeed: 23, reverseSpeed: 7, accel: 0, brake: 10, grip: 18, driftGrip: 5.5, steer: 0, health: 400, engine: { idle: 0, range: 0, rough: 0 } },
  // a bus carries whoever gets on: the whole company of players fits
  bus: { seats: 40, mass: 11000, maxSpeed: 22, reverseSpeed: 6, accel: 3.6, brake: 10, grip: 18, driftGrip: 5.5, steer: 0.62, health: 340, engine: { idle: 32, range: 85, rough: 0.7, gears: 4, loud: 1.2, recorded: 'volvof6' } },
  busRear: { seats: 0, mass: 6500, maxSpeed: 22, reverseSpeed: 6, accel: 0, brake: 10, grip: 18, driftGrip: 5.5, steer: 0, health: 340, engine: { idle: 0, range: 0, rough: 0 } },
};

/** A van's horn, a lorry's air horn. */
const HORNS: Record<Kind, string | undefined> = { van: 'van', truck: 'truck-1', tractor: 'truck-2', trailer: undefined, bus: 'bus', busRear: undefined };

export function heavy(o: {
  id: string;
  category?: VehicleDef['category'];
  name: string;
  kind: Kind;
  /** Length, width, height, wheelbase (m). */
  dims: [number, number, number, number];
  colors: string[];
  /** In traffic, parked. */
  weight: [number, number];
  shape: BodyShape;
  face?: CarFace;
  axles?: number[];
  features?: string[];
  roads?: RoadClass[];
  tows?: VehicleDef['tows'];
  carries?: VehicleDef['carries'];
  towed?: VehicleDef['towed'];
  /** The roof's colour, when not the body's. */
  roof?: string;
  /** The rounds it goes, and how it is driven. */
  round?: VehicleDef['round'];
  /** It sells something from a hatch (`src/data/vendors.ts`). */
  vendor?: VehicleDef['vendor'];
  pace?: VehicleDef['pace'];
  /** A working vehicle with a crew of its own (a fire engine): who drives it, its siren, its cannon, its own drive. */
  service?: Pick<VehicleDef, 'driver' | 'crew' | 'sirens' | 'hose' | 'horn'> & Partial<Pick<VehicleDef, 'maxSpeed' | 'accel' | 'health'>>;
}): VehicleDef {
  const [length, width, height, wheelbase] = o.dims;
  return {
    ...(o.category ? { category: o.category } : {}),
    id: o.id, name: o.name, length, width, ...DRIVE[o.kind],
    horn: HORNS[o.kind], ...(o.towed ? {} : { radio: ['radio1rock', 'veselinaretro', 'horizont', 'longroad'] }),
    colors: o.colors,
    trafficWeight: o.weight[0], parkedWeight: o.weight[1], driver: 'civilian', crew: [], siren: false,
    roads: o.roads, tows: o.tows, towed: o.towed,
    ...(o.carries ? { carries: o.carries } : {}), ...(o.round ? { round: o.round } : {}), ...(o.vendor ? { vendor: o.vendor } : {}), ...(o.pace ? { pace: o.pace } : {}),
    ...(o.service ? { ...o.service, siren: true } : {}),
    style: {
      cabinStart: 0.1, cabinEnd: 0.66, corner: 0.2, taper: 0.04, roof: o.roof ?? 'body', glass: '#141c25', trim: '#18191c',
      height, wheelbase, axles: o.axles, shape: o.shape, face: o.face,
    },
    features: o.features ?? [],
  };
}

const PILLARS = { b: BLACK, c: 'body', cWidth: 0.2 };

/** A panel van's body (Ford Transit-like proportions); the game's own delivery van wears it too. */
export const PANEL_VAN: BodyShape = {
  kind: 'van', ground: 0.4, nose: 0.98, belt: 1.24, beltRise: 0, bonnet: 0.92, windscreen: 0.66, rearWindow: 0, deck: 0,
  tumblehome: 0.9, pillars: PILLARS, cab: { windows: 0.95, glass: 2.02 }, corner: 0.24, lamps: { front: 1.0, rear: 0.85 }, wheel: 0.36,
};
export const PANEL_VAN_FACE: CarFace = {
  grille: { width: 0.44, height: 0.26, drop: 0.12, mesh: MESH, frame: '#2a2c30', bars: { dir: 'horizontal', count: 3, color: CHROME }, taper: 0.86 },
  lamps: { width: 0.2, height: 0.13, drl: 'line' },
  tails: { width: 0.09, height: 0.34 },
};

/** A tractor unit's cab: flat front, high roof with its spoiler, sleeper behind the doors. */
const TRACTOR_CAB = (o: { belt: number; height: number; windows: number; length: number }): BodyShape => ({
  kind: 'truck', ground: 0.55, nose: 0, belt: o.belt, beltRise: 0, bonnet: 0, windscreen: 0.2, rearWindow: 0, deck: 0,
  tumblehome: 0.95, pillars: PILLARS, cab: { windows: o.windows, length: o.length, height: o.height }, corner: 0.16,
  lamps: { front: 0.82, rear: 0.85 }, wheel: 0.5,
});

/** The curtain-sider and the reefer behind the tractor units: 13.6 m boxes on three axles. */
const TRAILER_AXLES = [-1.2, -2.51, -3.82];
const trailer = (cargo: { floor: number; top: number }): BodyShape => ({
  kind: 'trailer', ground: cargo.floor, nose: 0, belt: cargo.floor, beltRise: 0, bonnet: 0, windscreen: 0, rearWindow: 0, deck: 0,
  tumblehome: 1, pillars: PILLARS, cargo, corner: 0.08, lamps: { front: 0, rear: cargo.floor + 0.12 }, wheel: 0.46,
});

export const SOFIA_TRUCKS: VehicleDef[] = [
  // ---- vans
  heavy({
    // W907 Sprinter panel van, L2H2: 5932 × 2020 × 2680 mm, wheelbase 3665 mm
    id: 'sprinter', name: 'Mercedes-Benz Sprinter', kind: 'van', dims: [5.932, 2.02, 2.68, 3.665], weight: [2, 0.8],
    colors: [WHITE, WHITE, WHITE, WHITE, WHITE, SILVER, GREY, BLACK, '#2e5288'],
    shape: { ...PANEL_VAN, nose: 1.0, belt: 1.25, bonnet: 1.0, windscreen: 0.7, cab: { windows: 0.95, glass: 2.08 }, lamps: { front: 1.02, rear: 0.85 } },
    face: {
      grille: { width: 0.4, height: 0.3, drop: 0.14, mesh: MESH, frame: CHROME, bars: { dir: 'horizontal', count: 3, color: CHROME }, taper: 0.9 },
      lamps: { width: 0.21, height: 0.13, drl: 'l' },
      tails: { width: 0.09, height: 0.36 },
    },
    features: ['mirrors'],
  }),
  heavy({
    // Mk8 Transit panel van, L2H2: 5531 × 2059 × 2550 mm, wheelbase 3300 mm
    id: 'transit', name: 'Ford Transit', kind: 'van', dims: [5.531, 2.059, 2.55, 3.3], weight: [1.5, 0.6],
    colors: [WHITE, WHITE, WHITE, WHITE, SILVER, GREY, '#1f2c46', '#8e1c22'],
    shape: PANEL_VAN,
    face: PANEL_VAN_FACE,
    features: ['mirrors'],
  }),
  heavy({
    // 2017 Crafter panel van, medium wheelbase, high roof: 5986 × 2040 × 2590 mm, wheelbase 3640 mm
    id: 'crafter', name: 'Volkswagen Crafter', kind: 'van', dims: [5.986, 2.04, 2.59, 3.64], weight: [1, 0.4],
    colors: [WHITE, WHITE, WHITE, SILVER, GREY, BLACK],
    shape: { ...PANEL_VAN, nose: 0.96, bonnet: 0.98, windscreen: 0.66 },
    face: {
      // thin chrome slats run across the grille from lamp to lamp
      grille: { width: 0.56, height: 0.13, drop: 0.02, mesh: MESH, bars: { dir: 'horizontal', count: 2, color: CHROME } },
      intake: { width: 0.6, height: 0.16, color: MESH },
      lamps: { width: 0.2, height: 0.12, drl: 'line' },
      tails: { width: 0.09, height: 0.34 },
    },
    features: ['mirrors'],
  }),
  heavy({
    // Daily 35S panel van, 12 m³: 5990 × 2010 × 2620 mm, wheelbase 3520 mm; a lorry's ladder frame under it
    id: 'daily', name: 'Iveco Daily', kind: 'van', dims: [5.99, 2.01, 2.62, 3.52], weight: [0.8, 0.3],
    colors: [WHITE, WHITE, WHITE, SILVER, '#2e5288', '#8e1c22'],
    shape: { ...PANEL_VAN, ground: 0.46, nose: 1.06, belt: 1.32, bonnet: 0.86, windscreen: 0.6, cab: { windows: 0.95, glass: 2.12 }, lamps: { front: 1.08, rear: 0.9 } },
    face: {
      // the big hexagonal grille
      grille: { width: 0.48, height: 0.36, drop: 0.18, mesh: '#1d1f22', frame: '#2a2c30', bars: { dir: 'horizontal', count: 4, color: '#3a3d42' }, taper: 0.78 },
      lamps: { width: 0.2, height: 0.14, drl: 'l' },
      tails: { width: 0.09, height: 0.36 },
    },
    features: ['mirrors'],
  }),
  heavy({
    // T6.1 Transporter Kombi, glazed all along: 4904 × 1904 × 1990 mm, wheelbase 3000 mm
    id: 'transporter', name: 'Volkswagen Transporter', kind: 'van', dims: [4.904, 1.904, 1.99, 3.0], weight: [1.2, 0.8],
    colors: [WHITE, WHITE, SILVER, GREY, BLACK, '#1f2c46', '#8e1c22'],
    shape: { ...PANEL_VAN, ground: 0.34, nose: 0.92, belt: 1.12, bonnet: 0.95, windscreen: 0.9, cab: { windows: 3.25 }, tumblehome: 0.88, lamps: { front: 0.92, rear: 0.82 }, wheel: 0.34 },
    face: {
      grille: { width: 0.5, height: 0.12, drop: 0.02, mesh: MESH, bars: { dir: 'horizontal', count: 2, color: CHROME } },
      intake: { width: 0.6, height: 0.14, color: MESH },
      lamps: { width: 0.21, height: 0.11, drl: 'line' },
      tails: { width: 0.1, height: 0.3 },
    },
    features: ['mirrors'],
  }),

  // ---- box lorries
  heavy({
    // Atego 1224 with a dry box: 8500 × 2550 × 3600 mm, wheelbase 4800 mm, the S cab 2.95 m tall
    id: 'atego', name: 'Mercedes-Benz Atego', kind: 'truck', dims: [8.5, 2.55, 3.6, 4.8], weight: [0.8, 0],
    colors: [WHITE, WHITE, WHITE, SILVER, '#2e5288', '#8e1c22'],
    shape: {
      kind: 'truck', ground: 0.55, nose: 0, belt: 1.72, beltRise: 0, bonnet: 0, windscreen: 0.16, rearWindow: 0, deck: 0,
      tumblehome: 0.95, pillars: PILLARS, cab: { windows: 1.15, length: 1.95, height: 2.95 }, cargo: { floor: 1.18, top: 3.6, color: '#e6e8ea' },
      corner: 0.16, lamps: { front: 0.8, rear: 1.3 }, wheel: 0.47,
    },
    face: {
      grille: { width: 0.5, height: 0.44, drop: -0.58, mesh: '#1d1f22', frame: CHROME, bars: { dir: 'horizontal', count: 3, color: CHROME } },
      lamps: { width: 0.17, height: 0.14, drl: 'line' },
      tails: { width: 0.14, height: 0.1 },
    },
    features: ['truckMirrors', 'sunVisor'],
    roads: LORRY_ROADS,
  }),
  heavy({
    // TGL 12.250 curtain-sider: 7900 × 2550 × 3500 mm, wheelbase 4250 mm, the C cab 2.9 m tall
    id: 'tgl', name: 'MAN TGL', kind: 'truck', dims: [7.9, 2.55, 3.5, 4.25], weight: [0.8, 0],
    colors: [WHITE, WHITE, SILVER, GREY, '#2e5288'],
    shape: {
      kind: 'truck', ground: 0.55, nose: 0, belt: 1.7, beltRise: 0, bonnet: 0, windscreen: 0.16, rearWindow: 0, deck: 0,
      tumblehome: 0.95, pillars: PILLARS, cab: { windows: 1.1, length: 1.85, height: 2.9 }, cargo: { floor: 1.15, top: 3.5, color: '#5f6e7c' },
      corner: 0.14, lamps: { front: 0.78, rear: 1.27 }, wheel: 0.46,
    },
    face: {
      // black slats across the whole front under the windscreen
      grille: { width: 0.62, height: 0.46, drop: -0.6, mesh: '#121315', bars: { dir: 'horizontal', count: 5, color: '#2c2e32' } },
      lamps: { width: 0.17, height: 0.13, drl: 'l' },
      tails: { width: 0.14, height: 0.1 },
    },
    features: ['truckMirrors'],
    roads: LORRY_ROADS,
  }),

  // ---- the fire brigade: never in traffic, sent to a fire (`FIRE.brigade`, src/data/fire.ts)
  heavy({
    // a MAN TGM 13.290 with a Rosenbauer body, as Sofia's fire stations run them: 8000 × 2500 × 3200 mm,
    // wheelbase 4200 mm, the crew cab for six 2.95 m tall; red, the white band, the blue beacons, the ladder and the roof cannon
    id: 'firetruck', name: 'Пожарна', kind: 'truck', dims: [8.0, 2.5, 3.2, 4.2], weight: [0, 0],
    colors: ['#c3161c'],
    shape: {
      kind: 'truck', ground: 0.55, nose: 0, belt: 1.72, beltRise: 0, bonnet: 0, windscreen: 0.16, rearWindow: 0, deck: 0,
      tumblehome: 0.95, pillars: PILLARS, cab: { windows: 2.1, length: 2.75, height: 2.95 }, cargo: { floor: 1.05, top: 3.15, color: 'body' },
      corner: 0.14, lamps: { front: 0.78, rear: 1.2 }, wheel: 0.47,
    },
    face: {
      grille: { width: 0.62, height: 0.46, drop: -0.6, mesh: '#121315', bars: { dir: 'horizontal', count: 5, color: '#2c2e32' } },
      lamps: { width: 0.17, height: 0.13, drl: 'l' },
      tails: { width: 0.14, height: 0.1 },
    },
    features: ['truckMirrors', 'fireLivery', 'fireBeacons', 'roofLadder', 'monitor'],
    service: {
      driver: 'firefighter', crew: ['firefighter', 'firefighter'], sirens: ['siren-hilo', 'siren-wail'], horn: 'truck-1',
      maxSpeed: 27, accel: 5.2, health: 340,
      hose: { at: 0.9, height: 3.6, reach: 34, near: 6, turn: 1.8, lift: 20 },
    },
  }),

  // ---- articulated lorries, now and then: a tractor unit and its trailer
  heavy({
    // Actros 1845 StreamSpace 4x2: 6000 × 2500 × 3850 mm, wheelbase 3700 mm; the fifth wheel just ahead of the back axle
    id: 'actros', name: 'Mercedes-Benz Actros', kind: 'tractor', dims: [6.0, 2.5, 3.85, 3.7], weight: [1.1, 0],
    colors: [WHITE, WHITE, SILVER, BLACK, '#2e5288', '#8e1c22'],
    shape: TRACTOR_CAB({ belt: 2.0, height: 3.85, windows: 1.3, length: 2.3 }),
    face: {
      grille: { width: 0.62, height: 0.72, drop: -0.78, mesh: '#1d1f22', frame: CHROME, bars: { dir: 'horizontal', count: 4, color: CHROME } },
      lamps: { width: 0.18, height: 0.16, drl: 'l' },
      tails: { width: 0.14, height: 0.12 },
    },
    features: ['truckMirrors', 'sunVisor'],
    roads: ARTIC_ROADS,
    tows: { trailer: 'curtainsider', at: 1.35 },
  }),
  heavy({
    // FH Globetrotter 4x2: 6000 × 2490 × 3900 mm, wheelbase 3700 mm
    id: 'volvofh', name: 'Volvo FH', kind: 'tractor', dims: [6.0, 2.49, 3.9, 3.7], weight: [1.1, 0],
    colors: [WHITE, WHITE, SILVER, '#2e5288', '#1f2c46', '#3f6b3a'],
    shape: TRACTOR_CAB({ belt: 2.05, height: 3.9, windows: 1.3, length: 2.35 }),
    face: {
      // the tall grille with one diagonal-looking chrome band, lamps with a V of light
      grille: { width: 0.6, height: 0.78, drop: -0.82, mesh: '#141518', frame: '#2a2c30', bars: { dir: 'horizontal', count: 2, color: CHROME }, taper: 0.92 },
      lamps: { width: 0.2, height: 0.16, drl: 'c' },
      tails: { width: 0.14, height: 0.12 },
    },
    features: ['truckMirrors', 'sunVisor'],
    roads: ARTIC_ROADS,
    tows: { trailer: 'reefer', at: 1.35 },
  }),
  heavy({
    // a 13.6 m curtain-sider on three axles, the kingpin 1.6 m behind its front
    id: 'curtainsider', name: 'Ремарке', kind: 'trailer', dims: [13.6, 2.55, 4.0, 0], weight: [0, 0],
    colors: [WHITE, WHITE, SILVER, GREY, '#2e5288', '#1f2c46', '#8e1c22', '#3f6b3a'],
    shape: trailer({ floor: 1.2, top: 3.95 }),
    axles: TRAILER_AXLES,
    towed: { kingpin: 1.6 },
  }),
  heavy({
    // a 13.6 m refrigerated box, white
    id: 'reefer', name: 'Хладилно ремарке', kind: 'trailer', dims: [13.6, 2.6, 4.0, 0], weight: [0, 0],
    colors: [WHITE, '#f3f2ec'],
    shape: trailer({ floor: 1.25, top: 3.95 }),
    axles: TRAILER_AXLES,
    towed: { kingpin: 1.6 },
  }),
];
