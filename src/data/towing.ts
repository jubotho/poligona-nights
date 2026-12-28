/**
 * THE TOW TRUCK ("паяк") — when it comes, which cars it takes, how long there is to run back
 * to one's car, and what it costs to get it out of the impound lot. Read by
 * `systems/TowTrucks.ts`; how a truck carries a car: `systems/Hitches.ts` and `carries` on the
 * vehicle. Metres, seconds.
 */
export const TOWING = {
  vehicle: 'towtruck',
  /** One comes to a player's streets this often, and at most so many are out in the whole world. */
  every: [70, 130] as [number, number],
  atOnce: 6,
  /** How far from the car it takes it sets off. */
  from: [90, 170] as [number, number],
  /** A player's own car left standing on the carriageway is taken once it stood so long with its owner this far away. */
  own: { after: 30, away: 25, reach: 260 },
  /** Otherwise a car parked by the kerb this near a player, and this near the edge of the carriageway. */
  parked: { near: 25, reach: 100, kerb: 3.5 },
  /** Only what fits on its bed. */
  fits: { length: 5.3, mass: 3000 },
  /** It stands by the car, lamps flashing, so long before it lifts it. */
  before: 7,
  /** How fast the crane moves the car (m/s) and turns it (rad/s). */
  lift: { speed: 0.9, turn: 0.8 },
  /** Not there after this long, out of sight: it is taken off the streets. */
  giveUp: 45,
  /** With a car on its back, out of sight and this far from everyone, it has taken it to the lot. */
  gone: 70,
  /** What it costs to take a car out of the lot (what the player has, if less). */
  fee: 50,
  /**
   * The lots: in each square of the city this wide, the parking places with the most others
   * within `round` of them.
   */
  lot: { square: 1400, round: 35 },
};
