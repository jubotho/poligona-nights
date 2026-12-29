import type { AnchorSpec } from '../world/WorldMap';
import type { RoadClass } from '../world/OsmParser';

/** PICKUP REGISTRY — things lying in the world. Add an entry to add a pickup kind. */
export interface PickupDef {
  id: string;
  label: string;
  color: string;
  glyph: 'cross' | 'cash' | 'bag' | 'envelope' | 'box';
  effect:
    | { type: 'health'; amount: number }
    | { type: 'cash'; min: number; max: number }
    | { type: 'quest' };
  /** Seconds until it reappears; 0 = one-off. */
  respawn: number;
  /** Not shown on the minimap: it has to be found (a lost thing). */
  hidden?: boolean;
}

export const PICKUPS: PickupDef[] = [
  { id: 'medkit', label: 'Аптечка', color: '#ff4d5e', glyph: 'cross', effect: { type: 'health', amount: 60 }, respawn: 75 },
  { id: 'cash', label: 'Пари', color: '#7ee081', glyph: 'cash', effect: { type: 'cash', min: 20, max: 120 }, respawn: 0 },
  { id: 'cash_big', label: 'Пачка пари', color: '#7ee081', glyph: 'cash', effect: { type: 'cash', min: 300, max: 600 }, respawn: 180 },
  { id: 'stash', label: 'Касата на блока', color: '#ff2e88', glyph: 'bag', effect: { type: 'quest' }, respawn: 0 },
  // whatever a neighbour lost in the yard (src/data/jobs.ts)
  { id: 'lost_item', label: 'Намерено!', color: '#ffd23a', glyph: 'bag', effect: { type: 'quest' }, respawn: 0, hidden: true },
  // things a mission scatters to be gathered (`COLLECT`)
  { id: 'letter', label: 'Взето!', color: '#f4f1ea', glyph: 'envelope', effect: { type: 'quest' }, respawn: 0, hidden: true },
  { id: 'parcel', label: 'Взето!', color: '#c98a4b', glyph: 'box', effect: { type: 'quest' }, respawn: 0, hidden: true },
];
/** A road that is never empty (`WORLD_CONFIG.ambient.busyRoads`). */
export interface BusyRoad {
  /** Its real name, as OSM spells it (alternatives with |). */
  name: string;
  /** Moving cars per km of lane on it within `reach` metres of the player (instead of its class's `perKm`). */
  perKm: number;
  reach: number;
  /**
   * Some of the superbikes that come out on it ride at one set speed, far past the road's:
   * this `share` of them, at `kmh` (they need a top speed above it).
   */
  racers?: { share: number; kmh: number };
}

export const PICKUP_BY_ID: Record<string, PickupDef> = Object.fromEntries(PICKUPS.map((p) => [p.id, p]));

const rel = (u: number, v: number, snap: AnchorSpec['snap'] = 'curb'): AnchorSpec => ({ kind: 'rel', u, v, snap });

/**
 * Where a new game starts: behind the wheel on бул. „Цариградско шосе“, in the lanes out
 * towards Mladost, 160 m before the Shell (the booth of Poligona), McDonald's ahead on the left.
 */
const START: AnchorSpec = {
  kind: 'near', dist: 160, bearing: 272, snap: 'lane',
  of: { kind: 'landmark', name: 'Shell', snap: 'none', fallback: rel(0.22, 0.7, 'none') },
};

/**
 * Where a player is sent on foot (`world/OpenSpots.ts`): everyone who asks for something and
 * everything to be found stands in the open, easily come to, never in a tree or a wood. Kept
 * `crown` metres from a tree's crown (seen in the aerial photos), never on `wild` land (bushes,
 * woods, water) nor on a `lawn` but for a path across it; a thing also `clear` metres from a
 * crown (Google's trees are wider than the photos'), `wall` from a wall and at most `way` from a
 * pavement or a path. The anchor snaps `curb` and `open` try along
 * the street up to `along` metres either way, `steps` apart, `out` metres off the kerb, then
 * anything within `near` metres, on a grid of `grid`. A single thing to be found is looked for a
 * place with `room` round it: so far from a wall and from a crown (Google's city swells both, and
 * a yard between them is a trap there), when there is one within `room.near` metres.
 */
export const OPEN_SPOT = {
  wild: ['scrub', 'water'] as string[], lawn: ['grass'] as string[], crown: 1.5, clear: 3, wall: 0.8, way: 3,
  along: 16, steps: 4, out: [1.5, 2.4, 1.2], near: 60, grid: 2,
  room: { wall: 4, crown: 5, near: 30 },
};

/** World setup: spawn points, fixed pickups and ambient population — all by anchor. */
export const WORLD_CONFIG = {
  /** The home district's name; elsewhere the HUD names the nearest mapped neighbourhood. */
  district: 'кв. Полигона',
  city: 'София',
  /** A new game starts in your car (`starterVehicle.startInside`), here. */
  playerStart: START,
  /**
   * Where you come round. After a crash knocks you out: by the hospital or clinic of the map
   * nearest to where you fell; after an arrest: by the nearest police station. Each is looked
   * for `within` metres as the crow flies; where the map knows none that near (or holds only
   * a part of the city), at `else`: the district's own hospital and square.
   */
  comeRound: {
    dead: { kinds: ['hospital', 'clinic'], within: 8000, else: { kind: 'landmark', name: 'СБАЛОБ|Очна Болница', snap: 'curb', fallback: rel(0.3, 0.62) } as AnchorSpec },
    busted: { kinds: ['police'], within: 15000, else: { kind: 'landmark', name: 'пл. Тракия', snap: 'curb', fallback: rel(0.1, 0.65) } as AnchorSpec },
  },
  startingCash: 250,
  /**
   * Looking for a way through the streets. A route may lead across the whole city, so it is
   * looked for a little each step (`systems/Routes.ts`): `perStep` junctions visited a step
   * for all the players together (what a step may spend on routes, however many ask),
   * `atOnce` of them the moment one is asked for (a way to somewhere near is there at
   * once). The GPS keeps a route while the player is within `offRoute` metres of it and
   * its end has not moved by `moved` metres, and after finding no way tries again once the
   * player has gone `retry` metres. A police car's way to where its player was last seen is
   * found at once, so it is short of breath: `chase.visits` junctions at most, leaning
   * `chase.haste` times harder towards the goal than the quickest way would (1: the
   * quickest way; 2 finds one a few percent slower five times sooner).
   */
  routes: { perStep: 1000, atOnce: 400, offRoute: 45, moved: 25, retry: 150, chase: { visits: 6000, haste: 2 } },
  /**
   * Riding in another player's car: in beside them (they drive, you only ride) and out
   * again only while it stands almost still (`stopped` m/s). A car seats `seats` people,
   * the driver too, unless its vehicle says otherwise (`seats`).
   */
  ride: { stopped: 1.5, seats: 4 },
  /**
   * Your car: one of the top cars, picked at random (`g.rng`) each time a player comes into
   * the game. A new game starts behind its wheel (`startInside`). It is yours (driving off
   * in it is no theft), it is never cleared away, and the same one is waiting at `at` after
   * a wreck. `beside` is a second car of theirs (now the bumper car): parked beside them each time
   * they come into the game or come round (hospital, the station), unless they are in it.
   */
  starterVehicle: { vehicles: ['m5', 'm4', 'mustang', 'rs6', 'gtr', 'amggt', 'p911', 'huracan'], at: START, startInside: true, beside: 'dodgem' },
  playerLook: { shirt: '#c8473b', pants: '#27303d', skin: '#e2b48c', hair: '#2a2018', hat: 'none', hatColor: '#000000', build: 1.08 },
  pickups: [
    { pickup: 'medkit', at: { kind: 'landmark', name: 'Галантус', snap: 'curb', fallback: rel(0.06, 0.6) } },
    { pickup: 'medkit', at: { kind: 'landmark', name: 'Кардиопревент', snap: 'curb', fallback: rel(0.32, 0.66) } },
    { pickup: 'medkit', at: { kind: 'road', name: 'Капитан Димитър Списаревски', t: 0.5, snap: 'curb', fallback: rel(0.7, 0.1) } },
    { pickup: 'medkit', at: { kind: 'road', name: 'Михаил Тенев', t: 0.5, snap: 'curb', fallback: rel(0.7, 0.85) } },
    { pickup: 'cash_big', at: { kind: 'landmark', name: 'Tavex', snap: 'curb', fallback: rel(0.5, 0.88) } },
    { pickup: 'cash_big', at: { kind: 'landmark', name: 'Rotto', snap: 'curb', fallback: rel(0.15, 0.88) } },
  ] as { pickup: string; at: AnchorSpec }[],
  /**
   * Street lamps, lit when the street lights come on (`lights` in timeOfDay.ts). The map
   * has none of the real ones, so they stand along drivable roads (world/StreetLamps.ts):
   * one every `spacing` metres by road class (a class left out gets none), on the right
   * kerb, on both where the road is wider than `bothSidesFrom` metres. Each lights
   * `radius` metres of Google's city round it. The poles are drawn out to `drawn` metres
   * from the camera, and every lamp drawn lights the city: their light is drawn into a map
   * of the ground round the camera, in texels of `cell` metres, which the city reads
   * (render/three/LightMap.ts).
   */
  streetLights: {
    spacing: { trunk: 34, primary: 30, secondary: 30, tertiary: 28, residential: 26, link: 30, service: 34 } as Partial<Record<RoadClass, number>>,
    bothSidesFrom: 13,
    kerb: 1.2,
    /** No lamp stands closer than this to any road (m); one that would steps back off it, at most `moveBack` m, or is left out. */
    clearance: 0.6,
    moveBack: 4,
    height: 7.5,
    color: '#ffa850',
    radius: 22,
    strength: 2.3,
    cell: 2,
    drawn: 220,
  },
  /**
   * Headlights (dusk and night): the cars nearest the camera with their lights on throw a
   * pool of light on Google's city ahead of them (`render/three/HeadLights3D.ts`). Metres.
   */
  headlights: {
    /** How far ahead of the nose the light reaches, and how much wider than the car it gets per metre ahead. */
    reach: 34,
    spread: 0.3,
    /** The lamps' height over the ground; what lies more than `below` under them stays dark (the street under a bridge). */
    height: 0.65,
    below: 2.5,
    /** How fast the top of the light rises ahead (a low beam: walls are lit low near the car, higher further on). */
    rise: 0.05,
    color: '#fff0d2',
    strength: 1.05,
    /**
     * The lit cars round the camera light the city, all of them at once: their pools are
     * drawn into a map of the ground `within` metres each way from the camera, in texels of
     * `cell` metres, which the city reads (render/three/LightMap.ts). The light fades out
     * towards the map's edge.
     */
    within: 90,
    cell: 0.5,
    /** A car standing more than this over the street under it (on a bridge) has its pool kept apart from those of the street's cars: the two would put each other out. */
    raised: 1,
  },
  ambient: {
    /**
     * Moving cars: on the lanes within `reach` metres of the player, `perKm` cars per km of
     * lane by road class (OSM `highway` → class in `world/osmTags.ts`; a class left out
     * gets none), on a busy afternoon; the hour of the day scales it (`traffic` in
     * `timeOfDay.ts`). Dead ends never get any.
     */
    traffic: {
      perKm: { trunk: 14, primary: 22, secondary: 20, tertiary: 18, residential: 12, link: 8 } as Partial<Record<RoadClass, number>>,
      reach: 150,
      /**
       * The circle sits ahead of a moving player, `seconds` of their speed and at most `max`
       * metres, so the street ahead of them fills, not the one behind.
       */
      lead: { seconds: 5, max: 70 },
      /**
       * On these classes a new car may also appear in sight, far ahead (`popInBeyond` metres
       * or more, in the haze), as on a busy road: a straight boulevard ahead is always seen.
       */
      popIn: ['trunk', 'primary', 'secondary'] as RoadClass[],
    },
    /** Parked cars (only without aerial photos: bays over OSM car parks) / pedestrians kept alive around the player. */
    parked: 10,
    pedestrians: 12,
    /**
     * Where the aerial photos show parked cars (`public/imagery/cars.json`), every one of
     * them within this many metres gets a car, nearest first, up to `photoParkedMax`.
     * New ones appear out of sight, or in sight from `photoParkedPopIn` metres out (small,
     * where Google's photographed city already shows a car), so a street ahead is lined too.
     */
    photoParkedRadius: 120,
    photoParkedMax: 90,
    photoParkedPopIn: 80,
    /**
     * Past the edge of the photos (a map wider than them) cars stand in the bays laid over
     * mapped car parks: this share of the bays holds a car, the same ones every time.
     */
    bayFill: 0.5,
    /**
     * Roads that are never empty, like the real boulevard: while the player is near one,
     * its lanes within `reach` carry `perKm` cars per km of lane (in place of the class's).
     */
    busyRoads: [{ name: 'Цариградско шосе', perKm: 12, reach: 220, racers: { share: 0.3, kmh: 320 } }] as BusyRoad[],
    /**
     * New cars appear out of sight; on a busy road (and a class of `traffic.popIn`) also in
     * sight, but only this many metres away or more (small, in the haze), so the oncoming
     * lanes fill up too.
     */
    popInBeyond: 170,
    /**
     * Drivers who sound their horn when stuck behind something: only this `share` of them,
     * once stuck `after` seconds, then every `every` seconds while still stuck; never two
     * horns in the world within `gap` seconds, and nobody honks at a siren.
     */
    honk: { share: 0.3, after: 5, every: [8, 16] as [number, number], gap: 1.5 },
    /**
     * Making way for a siren (a police unit's, or a player's in a police car): a car within
     * `cars` metres slows down, and one the siren comes up behind pulls over towards the
     * kerb (up to `aside` metres) and stops; people up to `people` metres ahead of it and
     * within `side` metres of its path step out of the way. A siren slower than `moving` (m/s)
     * for `stuck` seconds is held up by them: they drive on, and it gets through.
     */
    siren: { cars: 45, moving: 2.5, stuck: 3.5, aside: 1.8, people: 28, side: 4.5 },
  },
  /** Money that comes by itself: this much each second of play, while you hold less than `upTo`. */
  income: { perSecond: 5, upTo: 5000 },
  /** Fraction of cash lost when knocked out (an arrest costs by its stars: `fine` in `POLICE_RESPONSE`). */
  deathCashLoss: 0.1,
};
