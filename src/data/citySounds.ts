/**
 * What the city sounds like around the player, by the hour: the recordings are cut by
 * `npm run build-sounds` (`scripts/sounds/sounds.json`), named here by id, and played
 * by `core/CitySound.ts`. Hours are the game's (`src/data/timeOfDay.ts`).
 */

/** How the hour weighs a sound: `[hour, weight 0..1]` keyframes in order of the hour, round the clock. */
export type HourCurve = [number, number][];

/** A sound that is always there, looped, as loud as the hour (and the street) make it. */
export interface CityBed {
  sound: string;
  level: number;
  hours: HourCurve;
  /** Grows with the traffic that is out at this hour (`DayClock.traffic`). */
  traffic?: boolean;
  /** Only as loud as there are people near the player (0 none … 1 a crowd). */
  people?: boolean;
}

/** A sound now and then, from somewhere around the player: a dog, crows, a far siren. */
export interface CityCall {
  sounds: string[];
  level: number;
  hours: HourCurve;
  /** Seconds between two calls, at the hour's full weight. */
  every: [number, number];
}

const DAY: HourCurve = [[5, 0], [7, 1], [22, 1], [23.5, 0]];
const NIGHT: HourCurve = [[5, 1], [7, 0], [22, 0], [23.5, 1]];

export const CITY_SOUND = {
  beds: [
    { sound: 'traffic-far', level: 0.3, hours: [[1, 0.4], [6, 1], [22, 1]], traffic: true },
    { sound: 'city-day', level: 0.28, hours: DAY },
    { sound: 'city-night', level: 0.3, hours: NIGHT },
    { sound: 'birds-dawn', level: 0.3, hours: [[4.5, 0], [5.5, 1], [8, 0.8], [10, 0]] },
    { sound: 'birds-day', level: 0.2, hours: [[6, 0], [8, 1], [21, 1], [22.5, 0]] },
    { sound: 'crickets', level: 0.22, hours: [[4, 1], [5.5, 0], [22, 0], [23.5, 1]] },
    { sound: 'voices', level: 0.38, hours: [[0, 0.5], [7, 1], [23, 1]], people: true },
  ] as CityBed[],
  calls: [
    { sounds: ['dog-1', 'dog-2', 'dogs'], level: 0.22, hours: [[3, 1], [5, 0.5], [6, 0.3], [21, 0.4], [23.5, 1]], every: [30, 80] },
    { sounds: ['crows'], level: 0.2, hours: [[6, 0], [7.5, 1], [21, 1], [22.5, 0]], every: [50, 140] },
    { sounds: ['siren-far-1', 'siren-far-2'], level: 0.18, hours: [[0, 1]], every: [120, 300] },
  ] as CityCall[],
  /** The hero's own steps: a step every so many seconds, walking and running. */
  steps: { walk: 'steps-walk', run: 'steps-run', walkEvery: 0.5, runEvery: 0.33, level: 0.3 },
  /** Car sounds heard in the street: a door, a crash (and a light knock), tyres, the police siren. */
  door: 'door',
  crash: 'crash',
  knock: 'knock',
  tyres: 'tyres',
  /** The police sirens: each police car plays one of these, the same one every time (by its id). */
  siren: ['siren-yelp', 'siren-mixed'],
  /** The sirens to try (the sound lab; `?siren=<id>` puts one in every police car). */
  sirens: [
    { id: 'siren-yelp', name: 'Бърза' },
    { id: 'siren-mixed', name: 'Вой и бърза' },
    { id: 'siren-police', name: 'Вой (патрулка)' },
    { id: 'siren-wail', name: 'Вой 2' },
    { id: 'siren-hilo', name: 'Двутонова (старата)' },
  ],
  /**
   * The engines of the cars around the player, from their recordings: the `voices` nearest
   * (fewer on a phone: every loop of an engine plays at once)
   * moving cars within `reach` metres, at `level` of a car's own loudness, louder as they
   * come; heard through the street (muffled in a car or a room).
   */
  traffic: { voices: { computer: 3, phone: 2 }, reach: 55, level: 0.55 },
  /** A siren is heard from this many metres off, louder as it comes; one on the player's own car at `own`. */
  sirenHeard: { reach: 170, own: 0.8 },
  /** A fire engine's water is heard from this many metres off its nozzle or where it lands. */
  waterHeard: 45,
  /** People within `near` metres make a crowd of `crowd`. */
  people: { near: 32, crowd: 8 },
  /** The street heard from inside a room or a car: quieter and duller. */
  muffle: { indoors: { level: 0.3, hz: 650 }, car: { level: 0.55, hz: 1500 } },
};
