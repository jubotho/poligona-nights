/**
 * WANTED / POLICE TUNING — crimes, star thresholds and the escalating response.
 * Tweak numbers or add crimes here; the WantedSystem reads this generically.
 */
export interface CrimeDef {
  heat: number;
  /** Quiet crimes only count when a bystander or officer sees them. */
  needsWitness: boolean;
  /** Seconds before the same crime can add heat again. */
  cooldown: number;
  /** What it is called when they are let go: „Арестуваха те за …“. */
  charge: string;
}

export const CRIMES: Record<string, CrimeDef> = {
  vehicle_theft: { heat: 9, needsWitness: true, cooldown: 2, charge: 'кражба на кола' },
  carjack: { heat: 14, needsWitness: true, cooldown: 2, charge: 'отнета кола' },
  /** Taking a police car. */
  police_car_theft: { heat: 34, needsWitness: false, cooldown: 0.6, charge: 'кражба на патрулка' },
  vehicle_destroyed: { heat: 16, needsWitness: false, cooldown: 0.5, charge: 'взривена кола' },
  ram_police: { heat: 12, needsWitness: false, cooldown: 2.5, charge: 'блъскане на патрулка' },
  /** Frost (`src/data/frost.ts`): a passer-by frozen, an officer hit. Never a reward, always a star in the end. */
  freeze_civilian: { heat: 5, needsWitness: true, cooldown: 1.5, charge: 'замразен минувач' },
  chill_officer: { heat: 10, needsWitness: false, cooldown: 2, charge: 'замразен полицай' },
};

/** Heat required for 1..5 stars. */
export const STAR_HEAT = [0, 9, 40, 95, 170, 270];
export const MAX_STARS = 5;

export interface PoliceResponse {
  /** Response vehicles kept in play, and the mix they are drawn from. */
  units: number;
  vehicles: { id: string; weight: number }[];
  /** Seconds out of sight before the heat is gone. */
  evadeTime: number;
  /** Seconds between new units arriving. */
  spawnInterval: number;
  /** What an arrest at this many stars costs ($); who holds less loses all they hold. */
  fine: number;
}

/**
 * How an arrest goes: an officer at arm's length (`reach` m) fills the bar in `onFoot` or
 * `inCar` seconds (a car only once it is below `slow` m/s); moving off empties it at
 * `letGo` of a full bar a second. In a car it is slow, so a stop is not the end yet.
 * Stepping out of a car, the bar stands still for `outOfCar` seconds, the officers'
 * moment to grab you: else a bar the car had nearly filled ended on foot before you could
 * run (it fills three times faster there).
 */
export const ARREST = { onFoot: 1.6, inCar: 5, reach: { onFoot: 1.5, inCar: 2.6 }, slow: 1.5, letGo: 1.5, outOfCar: 1 };

/** Officers never shoot: more stars only bring more cars, to box you in and arrest you. */
export const POLICE_RESPONSE: PoliceResponse[] = [
  { units: 0, vehicles: [], evadeTime: 0, spawnInterval: 99, fine: 0 },
  { units: 1, vehicles: [{ id: 'police', weight: 1 }], evadeTime: 7, spawnInterval: 5, fine: 1000 },
  { units: 2, vehicles: [{ id: 'police', weight: 1 }], evadeTime: 10, spawnInterval: 4.5, fine: 3000 },
  { units: 3, vehicles: [{ id: 'police', weight: 1 }], evadeTime: 13, spawnInterval: 4, fine: 4000 },
  { units: 4, vehicles: [{ id: 'police', weight: 1 }], evadeTime: 16, spawnInterval: 3.5, fine: 6000 },
  { units: 5, vehicles: [{ id: 'police', weight: 1 }], evadeTime: 19, spawnInterval: 3, fine: 7000 },
];
