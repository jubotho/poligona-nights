/**
 * FIRE AND WATER — how long a burnt-out car burns, when the fire brigade comes and how
 * many engines it sends, and what the water of a fire engine's roof cannon does: it puts
 * fires out, knocks people over (they get up, unhurt) and shoves cars. Read by
 * `systems/FireBrigade.ts` (the calls and the engines' driving) and `systems/Hoses.ts`
 * (the water). Which vehicle carries a cannon is its `hose` (`HoseDef`, in its data).
 */

/** A water cannon on a vehicle's roof: where it sits and how it turns. */
export interface HoseDef {
  /** Metres ahead of the vehicle's centre (behind: negative), and how high the nozzle is above the road. */
  at: number;
  height: number;
  /** The furthest the water reaches, and the nearest it can be aimed (m). */
  reach: number;
  near: number;
  /** How fast the cannon turns (rad/s) and lifts or lowers its throw (m/s). */
  turn: number;
  lift: number;
}

export const FIRE = {
  /** A burnt-out car burns this long (s) unless the water puts it out. */
  wreckBurns: 150,
  /** A wreck still burning is never cleared from the street before this (s), while a player is within `near` metres of it. */
  keepBurning: 200,
  /** Fires further than this (m) from every player are left to burn out: no brigade, cleared as any wreck. */
  near: 400,

  /** The fire brigade: called when this many cars burn within `radius` metres of each other. */
  brigade: {
    call: 2,
    radius: 45,
    /** One engine for every `perEngine` burning cars, at most `most` to one fire (2 cars: 1; 5 cars: 2). */
    perEngine: 3,
    most: 3,
    /** At most this many engines out at once in the whole world (each looks for its own way). */
    atOnce: 8,
    /** The vehicles it sends, by weight. */
    vehicles: [{ id: 'firetruck', weight: 1 }],
    /** How far from the fire an engine sets off (m), out of everyone's sight, and how far apart in time two leave (s). */
    from: [110, 170] as [number, number],
    every: 2.5,
    /** An engine stops this much of its cannon's reach from the car it puts out; it drives straight there once it sees it this near (m). */
    stopAt: 0.7,
    direct: 180,
    /** Out of sight and not there after this long (s), it is taken off the streets (another may come). */
    giveUp: 100,
    /** Seconds it stands after the last fire is out, before it drives off. */
    linger: 4,
  },

  /** The water of a cannon. */
  water: {
    /** How wide the jet hits (m): at the nozzle, and the splash where it lands. */
    width: 0.7,
    splash: 2.6,
    /** Seconds of water a burning wreck needs to go out; a burning car (not yet blown up) needs less. */
    douse: 2.5,
    save: 0.8,
    /** A person in the jet is knocked over: thrown along it (m/s, less further off) and up a little. */
    push: 6,
    up: 1.4,
    /** A car in the jet slides along it (m/s for a car of `carMass` kg; a heavier one less); a motorbike goes down. */
    carPush: 1.7,
    carMass: 1400,
    /** How hard a motorbike is knocked (as a crash of that many m/s: `MOTORBIKES.throw`). */
    bikeKnock: 18,
  },
};
