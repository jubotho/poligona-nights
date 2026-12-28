import type { RoadClass } from '../world/OsmParser';
import type { BikeStyle } from './bikes';
import type { HoseDef } from './fire';
import { SOFIA_BIKES } from './bikes';
import { SOFIA_BUSES } from './buses';
import { CITY_SERVICE } from './cityService';
import { BUMPER_CARS } from './bumperCars';
import type { BumperDef } from './bumperCars';
import type { PlaneStyle } from './planes';
import { SOFIA_PLANES } from './planes';
import type { VehicleClass } from './quests';
import { SOFIA_CARS } from './sofiaCars';
import { PANEL_VAN, PANEL_VAN_FACE, SOFIA_TRUCKS } from './sofiaTrucks';

/**
 * VEHICLE REGISTRY — add an entry here to add a vehicle. Physics, AI, audio and the
 * 3D model are all generated from this data. `features` name optional parts
 * understood by the renderer (`VEHICLE_FEATURES_3D` in render/three/vehicleModel.ts).
 */
/**
 * How a car built to drift moves (`entities/driftModel.ts`): a single-track car with its own yaw
 * rate, tyres that let go past a slip angle, power that eats the rear's grip. SI units, radians.
 */
export interface DriftDef {
  /** Where the centre of gravity is along the wheelbase, from the front axle (0.5 = middle). */
  cg: number;
  /** Yaw inertia as a share of mass × wheelbase² (less is quicker to rotate). */
  inertia: number;
  /** Height of the centre of gravity (m): how much weight moves under power and brakes. */
  height: number;
  /** Peak grip of the front and rear tyres (× load). */
  gripFront: number;
  gripRear: number;
  /** The share of the rear's side grip left with the handbrake held. */
  slide: number;
  /** The slip angle at which a tyre holds most (rad); past it, grip falls. */
  peak: number;
  /** The share of the engine's pull that loads the rear tyres, and of the braking the rear takes. */
  drive: number;
  brakeRear: number;
  /** Lateral grip the rear keeps with the engine asking for all of it (0..1, squared). */
  spun: number;
  /** Yaw damping (1/s). */
  yawDamp: number;
  maxYaw: number;
  /** Steering lock at a crawl (rad) and how fast the wheels turn (rad/s). */
  lock: number;
  rate: number;
  /** The wheels' own counter-steer: its gain, and the body angle (rad) it starts from. */
  assist: number;
  assistFrom: number;
}

/** How a learner drives (`systems/Learners.ts`). */
export interface LearnerDef {
  /** The fastest they dare (m/s). */
  speed: number;
  /** Having slowed under this (m/s: a corner, a junction, a queue), they may stall as they pull away: how likely each time (0..1), how long the engine is dead (s), and how hard the car hops (m/s). */
  slow: number;
  stalls: number;
  dead: [number, number];
  hop: number;
  /** A horn blown this near (m) stalls them too, but not again for `calm` seconds. */
  horn: number;
  calm: number;
}

/**
 * A working vehicle on its rounds (`systems/Rounds.ts`). It is not in the mix of the traffic
 * (`trafficWeight` 0): a number of them is kept round every player, on its `roads`; it keeps to
 * the kerb lane and stops on the way. Metres, seconds.
 */
export interface RoundDef {
  /** The most kept round a player, and how long after one came the next may. */
  around: number;
  every: [number, number];
  /** Where it stops: at the map's bus stops, or every so many metres. */
  stops: 'bus' | [number, number];
  /** How long it stands, how gently it brakes for a stop (m/s²), how far over to the kerb it pulls in. */
  wait: [number, number];
  brake: number;
  over: number;
}

/** What a van on its rounds sells, and to whom it stops (`game/Vendors.ts`). Metres. */
export interface VendorDef {
  /** The food it sells (`STREET_FOODS`, food.ts). */
  food: string;
  /** Where its hatch is, ahead of its middle on its right side, and how near to it one is served. */
  hatch: number;
  reach: number;
  /** It sees someone wave this far off. */
  hail: number;
  /** What it plays as it goes (`TUNES`). */
  tune: string;
}

export interface VehicleDef {
  id: string;
  name: string;
  /** What missions and stats take it for, when its body says otherwise (`src/data/vehicleProfile.ts`). It changes neither looks nor physics. */
  category?: VehicleClass;
  /** People it seats, the driver too (`WORLD_CONFIG.ride.seats` when left out). */
  seats?: number;
  /** Metres. */
  length: number;
  width: number;
  /** Kilograms — heavier vehicles win collisions. */
  mass: number;
  /** m/s and m/s². */
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  brake: number;
  /** Lateral grip (m/s²): normal and with the handbrake pulled. */
  grip: number;
  driftGrip: number;
  /** Built to drift (`DriftDef`): it slides on the throttle, not only on the handbrake. */
  drift?: DriftDef;
  /** Maximum steering lock in radians. */
  steer: number;
  health: number;
  colors: string[];
  /** Relative odds of appearing in ambient traffic / parked. 0 = never. */
  trafficWeight: number;
  parkedWeight: number;
  /**
   * NPC type id (see npcs.ts) behind the wheel, and of each crew member for response
   * units (police officers get out to arrest a suspect who is on foot or stopped).
   */
  driver: string;
  crew: string[];
  /** It has a siren: its horn switches it on and off. */
  siren: boolean;
  /** The sirens it plays (one, the same every time, by its id); `CITY_SOUND.siren` when left out. */
  sirens?: string[];
  /** A water cannon on its roof (`src/data/fire.ts`): the fire brigade's engines put fires out with it, a player sprays it. */
  hose?: HoseDef;
  /** How the engine sounds (voiced by core/AudioSynth.ts) and how many gears it pulls through. */
  engine: EngineVoice;
  /** Its horn: one in `HORN_SOUNDS` (`src/data/sounds.ts`); a synthesised one without. */
  horn?: string;
  /** It has a radio, and these are the stations its driver would have on (`STATIONS`, `src/data/radio.ts`): each car one of them. None: no radio (a motorbike, a plane). */
  radio?: string[];
  /** Road classes it is sent onto in traffic (any when omitted): lorries keep to the big roads. */
  roads?: RoadClass[];
  /** A tractor unit: the trailer (a vehicle id) it pulls, coupled `at` metres behind its centre. */
  tows?: { trailer: string; at: number };
  /** A trailer: coupled to its tractor unit `kingpin` metres behind its own front. Never driven or parked on its own. */
  towed?: { kingpin: number };
  /** A flat bed that takes a car (`systems/Hitches.ts`): its middle, metres ahead of the centre (behind: negative), and its height. */
  carries?: { at: number; height: number };
  /** A driving school's car: how its learner drives it in traffic (`src/data/learner.ts`). */
  learner?: LearnerDef;
  /** It goes its rounds, stopping on the way: a city bus, a dustcart (`RoundDef`). */
  round?: RoundDef;
  /** On its rounds, it sells something from a hatch (`src/data/vendors.ts`). */
  vendor?: VendorDef;
  /**
   * A motorbike (`src/data/bikes.ts`): it leans into turns and rides by its own physics
   * (`entities/bikeRide.ts`), and is drawn as a bike with its rider (`render/three/bikeModel.ts`).
   */
  bike?: BikeStyle;
  /**
   * An aeroplane (`src/data/planes.ts`): it rolls on its wheels and flies by its own
   * physics (`entities/flight.ts`), and is drawn as a plane (`render/three/planeModel.ts`).
   * Its `width` is its fuselage's, `maxSpeed` its top speed level, `accel` its engines' pull.
   */
  plane?: PlaneStyle;
  /**
   * A bumper car (`src/data/bumperCars.ts`): it throws off what it runs into and hardly feels it
   * (`systems/Bumpers.ts`), and is drawn as one, its driver in the open (`render/three/bumperModel.ts`).
   */
  bumper?: BumperDef;
  /**
   * How it is driven in traffic, where it differs from a car's: its share of the road's
   * speed (`cruise`, and `busy` on a busy road: `WORLD_CONFIG.ambient.busyRoads`), how
   * often it appears on a busy road (`busyWeight`, in place of `trafficWeight`), and
   * whether it changes lanes (or, narrow enough, rides between them) to get past a slower car.
   */
  pace?: { cruise?: [number, number]; busy?: [number, number]; busyWeight?: number; overtake?: boolean };
  style: {
    /** Cabin position along the body, 0 = rear bumper, 1 = front bumper. */
    cabinStart: number;
    cabinEnd: number;
    /** Corner radius and nose taper as fractions of the width. */
    corner: number;
    taper: number;
    roof: string | 'body';
    glass: string;
    trim: string;
    /** Roof height in metres for anything taller than a saloon (1.4 when omitted). */
    height?: number;
    /** Distance between the axles in metres (60 % of the length when omitted). */
    wheelbase?: number;
    /** Every axle, metres ahead of the centre (behind: negative), when not just two `wheelbase` apart; those ahead steer. */
    axles?: number[];
    /** The real body shape; without one the 3D body is built from boxes. */
    shape?: BodyShape;
    /** What the front and back look like: grille, intake, lamps (how a make is recognised). */
    face?: CarFace;
  };
  features: string[];
}

/**
 * The real shape of a car, from its spec sheet and a side photo, in metres. The 3D
 * body is derived from it (render/three/vehicleShape.ts): the side silhouette with cut
 * wheel arches. Overall height is `style.height`, the wheelbase `style.wheelbase`.
 */
/**
 * A car's face, the way people tell makes apart: the grille between the head lamps,
 * the intake below it, the lamps and their daytime running lights, the tail lamps.
 * Widths are fractions of the car's width, heights in metres. No badges: the shapes
 * alone should say what the car is. Drawn by render/three/carFace.ts and the sprite.
 */
export interface CarFace {
  grille: {
    width: number;
    height: number;
    /** How far the grille's centre sits below the head-lamp line (m, default 0.08). */
    drop?: number;
    /** Colour of the grille mesh, and of its frame (no frame when omitted). */
    mesh: string;
    frame?: string;
    /** Chrome slats across the mesh, how many, and which way. */
    bars?: { dir: 'horizontal' | 'vertical'; count: number; color: string };
    /** Twin grilles with a gap between them (fraction of the grille width). */
    split?: number;
    /** Narrower at the bottom (trapezoid / hexagon look): bottom width as a fraction of the top. */
    taper?: number;
  };
  /** Air intake in the lower bumper. */
  intake?: { width: number; height: number; color: string };
  /** Head lamps: size, and the daytime running light inside them. */
  lamps: { width: number; height: number; drl?: 'line' | 'c' | 'l' | 'none' };
  /** Tail lamps: size, and a light strip joining them across the back. */
  tails: { width: number; height: number; bar?: boolean };
}

/**
 * An engine's voice. `idle` is the pitch (Hz) at idle and `range` the pitch it gains at
 * the redline; the optional rest is what makes a sports car sound like one.
 */
export interface EngineVoice {
  idle: number;
  range: number;
  /** Harshness 0..1: a rough diesel to a smooth six. */
  rough: number;
  /** Gears the note climbs through on the way to the top speed (4 when omitted). */
  gears?: number;
  /** The uneven lope of a big V8 at low revs, 0..1. */
  burble?: number;
  /** Turbo whistle under load, 0..1. */
  whine?: number;
  /** Pops and crackles from the exhaust on lifting off and on upshifts, 0..1. */
  crackle?: number;
  /** Loudness against an ordinary car (1). */
  loud?: number;
  /** A recorded engine (`ENGINE_SOUNDS` in `src/data/sounds.ts`) played in place of the synthesised note; the pops stay. */
  recorded?: string;
}

export interface BodyShape {
  /**
   * Rear end: hatch (short raked tailgate), estate (long roof, upright tailgate),
   * liftback (long sloping rear window over a short deck), sedan (separate boot),
   * suv (tall, upright tailgate), coupe (two long doors under a low roof; with a `deck`
   * the deck is a boot or, behind a short bonnet, the engine cover of a mid-engined car),
   * van (a cab with windows, then a tall cargo body to the roof), truck (a flat-fronted cab
   * over the engine, then its `cargo` box or, without one, the bare chassis of a tractor
   * unit), trailer (only a `cargo` box on wheels at the back), bus (glazed all along; an
   * articulated one is two: `bus.joint`).
   */
  kind: 'hatch' | 'estate' | 'liftback' | 'sedan' | 'suv' | 'coupe' | 'van' | 'truck' | 'trailer' | 'bus';
  /** Bottom of the body sides above the road. */
  ground: number;
  /** Top of the nose, where the bonnet starts. */
  nose: number;
  /** Window line at the foot of the windscreen, and how much it rises toward the rear. */
  belt: number;
  beltRise: number;
  /** Bonnet length: nose to the foot of the windscreen. */
  bonnet: number;
  /** Horizontal run of the windscreen and of the rear window. */
  windscreen: number;
  rearWindow: number;
  /** Boot deck behind the rear window (sedan, liftback); 0 for hatches and SUVs. */
  deck: number;
  /** Glasshouse width as a fraction of the body width (how far the sides lean in). */
  tumblehome: number;
  /**
   * Pillar colours ('body', 'trim' or a colour): B between the doors, C the rearmost
   * (`cWidth` metres wide at the window line), and an optional quarter pillar ahead of
   * a small rear quarter window.
   */
  pillars: { b: string; c: string; cWidth: number; quarter?: string };
  /** Chrome strips along the window line and above the side windows (and chrome door handles). */
  chrome?: boolean;
  /** Radius of the body's corners seen from above (default 0.38). */
  corner?: number;
  /** Heights of the head lamps and the tail lamps. */
  lamps: { front: number; rear: number };
  /** Wheel radius (m) when it is not the usual one for the body's height (big wheels under a low sports car). */
  wheel?: number;
  /**
   * A van's or a truck's cab: how far its side windows reach back from the windscreen
   * (a glazed minibus: nearly the whole length), a truck cab's length and roof height,
   * and the top of its windscreen (`glass`: the whole height when omitted on a van, a metre above the window line on a truck).
   */
  cab?: { windows: number; length?: number; height?: number; glass?: number };
  /**
   * A truck's or a trailer's cargo box: its floor and its top above the road, and the
   * colour of its sides (the vehicle's paint when omitted).
   */
  cargo?: { floor: number; top: number; color?: string };
  /**
   * A bus: the middles of its doors (m ahead of its centre, on its right side); the half of an
   * articulated one is open at its `joint`, and the bellows reach `bellows` metres from there to
   * the middle of the coupling.
   */
  bus?: { doors: number[]; joint?: 'front' | 'rear'; bellows?: number };
}

/** The game's own vehicles: the family car, taxis, services, response units. */
const BASE: VehicleDef[] = [
  {
    id: 'taxi', name: 'Жълто такси',
    length: 4.5, width: 1.82, mass: 1250, maxSpeed: 34, reverseSpeed: 15, accel: 8.4, brake: 17,
    grip: 25, driftGrip: 7, steer: 0.58, health: 110,
    colors: ['#f2c21a', '#f5c800', '#eab308'],
    // every tenth car of the traffic, more on the boulevards: as in Sofia
    trafficWeight: 12, parkedWeight: 1.5, driver: 'cabbie', crew: [], siren: false,
    pace: { busyWeight: 17 },
    engine: { idle: 62, range: 150, rough: 0.35, recorded: 'octavia' },
    horn: 'car-1', radio: ['horizont', 'veselinaretro', 'avto'],
    style: { cabinStart: 0.2, cabinEnd: 0.68, corner: 0.34, taper: 0.1, roof: 'body', glass: '#1c2733', trim: '#2a2a2a' },
    features: ['taxiSign', 'checker'],
  },
  {
    id: 'sedan', name: 'Стар седан',
    length: 4.3, width: 1.74, mass: 1100, maxSpeed: 31, reverseSpeed: 14, accel: 7.2, brake: 16,
    grip: 23, driftGrip: 6.5, steer: 0.58, health: 100,
    colors: ['#8a2f2a', '#2f4f7a', '#d8d4c8', '#3c5a45', '#6d6f76', '#b98b4a', '#1f2a3a', '#7a8fa3', '#5e3a2c'],
    trafficWeight: 1.5, parkedWeight: 1.5, driver: 'civilian', crew: [], siren: false,
    engine: { idle: 55, range: 135, rough: 0.5, recorded: 'polonez' },
    horn: 'car-5', radio: ['bgradio', 'radio1', 'tram'],
    style: { cabinStart: 0.22, cabinEnd: 0.66, corner: 0.26, taper: 0.06, roof: 'body', glass: '#1a232d', trim: '#c9c9c9' },
    features: ['chromeBumpers'],
  },
  {
    id: 'coupe', name: 'Спортно купе',
    length: 4.4, width: 1.86, mass: 1280, maxSpeed: 47, reverseSpeed: 18, accel: 13, brake: 22,
    grip: 30, driftGrip: 7.5, steer: 0.6, health: 95,
    colors: ['#d92b3a', '#0e8fd6', '#18a374', '#16171c', '#e8e8ee', '#7a2bd6'],
    trafficWeight: 0.4, parkedWeight: 0.5, driver: 'civilian', crew: [], siren: false,
    engine: { idle: 78, range: 240, rough: 0.2, recorded: 'rx7' },
    horn: 'car-2', radio: ['nrj', 'broken', 'maze'],
    style: { cabinStart: 0.24, cabinEnd: 0.6, corner: 0.44, taper: 0.2, roof: '#15161a', glass: '#10161d', trim: '#111111' },
    features: ['spoiler', 'stripe', 'hoodVents'],
  },
  {
    // The family car (WORLD_CONFIG.starterVehicle): one of a kind, so it never shows up in traffic
    // and no other car is painted orange (the city's old buses are, a lighter one).
    id: 'xtrail', name: 'X-Trail 2019',
    length: 4.69, width: 1.82, mass: 1620, maxSpeed: 37, reverseSpeed: 15, accel: 9, brake: 19,
    grip: 26, driftGrip: 7, steer: 0.58, health: 160,
    colors: ['#d8601c'],
    trafficWeight: 0, parkedWeight: 0, driver: 'civilian', crew: [], siren: false,
    engine: { idle: 58, range: 150, rough: 0.3, recorded: 'cruze' },
    horn: 'car-4', radio: ['city', 'avto'],
    // T32 facelift, Tekna: 4690 × 1820 × 1710 mm (roof rails on top), wheelbase 2705 mm
    style: {
      cabinStart: 0.04, cabinEnd: 0.7, corner: 0.3, taper: 0.08, roof: 'body', glass: '#131b24', trim: '#17181b', height: 1.7,
      wheelbase: 2.705,
      shape: {
        kind: 'suv', ground: 0.3, nose: 0.86, belt: 1.0, beltRise: 0.07, bonnet: 1.12, windscreen: 0.8, rearWindow: 0.24, deck: 0,
        tumblehome: 0.84, pillars: { b: '#141619', c: 'body', cWidth: 0.3, quarter: '#141619' }, chrome: true,
        lamps: { front: 0.8, rear: 1.0 },
      },
    },
    features: ['cladding', 'grille', 'roofRails', 'panoramicRoof', 'mirrors', 'skidPlate', 'alloys'],
  },
  {
    id: 'van', name: 'Бус за доставки',
    length: 5.4, width: 2.05, mass: 2200, maxSpeed: 27, reverseSpeed: 11, accel: 5.8, brake: 14,
    grip: 20, driftGrip: 6, steer: 0.5, health: 190,
    colors: ['#e9e6dc', '#c7ccd1', '#3d5f8a', '#8e2f2f', '#4a4f55'],
    trafficWeight: 0.6, parkedWeight: 0.6, driver: 'civilian', crew: [], siren: false,
    engine: { idle: 46, range: 105, rough: 0.7, gears: 6, recorded: 'vwvan' },
    horn: 'van', radio: ['avto', 'radio1rock', 'longroad'],
    style: { cabinStart: 0.72, cabinEnd: 0.9, corner: 0.2, taper: 0.05, roof: 'body', glass: '#1b242e', trim: '#2a2a2a', height: 2.5, wheelbase: 3.3, shape: PANEL_VAN, face: PANEL_VAN_FACE },
    features: ['mirrors'],
  },
  {
    id: 'police', name: 'Полицейска кола',
    length: 4.6, width: 1.88, mass: 1550, maxSpeed: 41, reverseSpeed: 17, accel: 11, brake: 21,
    grip: 29, driftGrip: 7.5, steer: 0.6, health: 170,
    colors: ['#f1f3f6'],
    trafficWeight: 0, parkedWeight: 0, driver: 'cop', crew: ['cop', 'cop'], siren: true,
    engine: { idle: 68, range: 190, rough: 0.3, recorded: 'crownvic' },
    horn: 'car-3', radio: ['radio1', 'avto'],
    style: { cabinStart: 0.22, cabinEnd: 0.66, corner: 0.3, taper: 0.08, roof: '#f1f3f6', glass: '#16202b', trim: '#1c3f8f' },
    features: ['policeLivery', 'lightbar', 'bullbar'],
  },
  {
    id: 'gangcar', name: 'Кола с тъмни стъкла',
    length: 4.7, width: 1.86, mass: 1500, maxSpeed: 38, reverseSpeed: 15, accel: 10, brake: 19,
    grip: 27, driftGrip: 7, steer: 0.58, health: 150,
    colors: ['#121317', '#1a1420', '#231a14'],
    trafficWeight: 0, parkedWeight: 0, driver: 'tracksuit', crew: [], siren: false,
    engine: { idle: 60, range: 170, rough: 0.45, recorded: 'srt8' },
    horn: 'car-2', radio: ['maze'],
    style: { cabinStart: 0.22, cabinEnd: 0.66, corner: 0.3, taper: 0.1, roof: 'body', glass: '#05070a', trim: '#b8962e' },
    features: ['chromeBumpers'],
  },
];

/** Every vehicle: the game's own plus the real cars, vans, lorries and motorbikes Sofia drives (sofiaCars.ts, sofiaTrucks.ts, bikes.ts), planes, bumper cars and the city's buses (buses.ts) and its working vehicles (cityService.ts). */
export const VEHICLES: VehicleDef[] = [...BASE, ...SOFIA_CARS, ...SOFIA_TRUCKS, ...SOFIA_BIKES, ...SOFIA_PLANES, ...BUMPER_CARS, ...SOFIA_BUSES, ...CITY_SERVICE];

export const VEHICLE_BY_ID: Record<string, VehicleDef> = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));
export const getVehicle = (id: string): VehicleDef => VEHICLE_BY_ID[id] ?? VEHICLES[1]!;
