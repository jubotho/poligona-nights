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
}

export const CRIMES: Record<string, CrimeDef> = {
  gunfire: { heat: 5, needsWitness: false, cooldown: 1.2 },
  assault: { heat: 6, needsWitness: true, cooldown: 0.8 },
  vehicle_theft: { heat: 9, needsWitness: true, cooldown: 2 },
  carjack: { heat: 14, needsWitness: true, cooldown: 2 },
  hit_and_run: { heat: 10, needsWitness: true, cooldown: 1 },
  murder: { heat: 24, needsWitness: true, cooldown: 0 },
  vehicle_destroyed: { heat: 16, needsWitness: false, cooldown: 0.5 },
  explosion: { heat: 30, needsWitness: false, cooldown: 0.5 },
  cop_assault: { heat: 34, needsWitness: false, cooldown: 0.6 },
  cop_murder: { heat: 62, needsWitness: false, cooldown: 0 },
  ram_police: { heat: 12, needsWitness: false, cooldown: 2.5 },
};

/** Heat required for 1..5 stars. */
export const STAR_HEAT = [0, 9, 40, 95, 170, 270];
export const MAX_STARS = 5;

export interface PoliceResponse {
  /** Response vehicles kept in play, and the mix they are drawn from. */
  units: number;
  vehicles: { id: string; weight: number }[];
  /** Officers open fire instead of only trying to arrest. */
  lethal: boolean;
  /** Seconds out of sight before the heat is gone. */
  evadeTime: number;
  /** Seconds between new units arriving. */
  spawnInterval: number;
}

export const POLICE_RESPONSE: PoliceResponse[] = [
  { units: 0, vehicles: [], lethal: false, evadeTime: 0, spawnInterval: 99 },
  { units: 1, vehicles: [{ id: 'police', weight: 1 }], lethal: false, evadeTime: 7, spawnInterval: 5 },
  { units: 2, vehicles: [{ id: 'police', weight: 1 }], lethal: true, evadeTime: 10, spawnInterval: 4.5 },
  { units: 3, vehicles: [{ id: 'police', weight: 1 }], lethal: true, evadeTime: 13, spawnInterval: 4 },
  { units: 4, vehicles: [{ id: 'police', weight: 3 }, { id: 'swat', weight: 1.4 }], lethal: true, evadeTime: 16, spawnInterval: 3.5 },
  { units: 5, vehicles: [{ id: 'police', weight: 2 }, { id: 'swat', weight: 2 }], lethal: true, evadeTime: 19, spawnInterval: 3 },
];
