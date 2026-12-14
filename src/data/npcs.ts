/**
 * NPC TYPE REGISTRY — add an entry here to add a kind of person. `brain` selects one
 * of the engine AI behaviours (see `BRAINS` in entities/Npc.ts):
 *   civilian  wanders the pavements, flees gunfire
 *   police    pursues the player while wanted, arrests or shoots
 *   hostile   guards its spot, attacks once provoked or flagged hostile
 *   follower  sticks with the player and rides along in vehicles
 *   contact   stands still and can be talked to
 */
export interface NpcTypeDef {
  id: string;
  name: string;
  brain: 'civilian' | 'police' | 'hostile' | 'follower' | 'contact';
  faction: 'civ' | 'police' | 'gang';
  health: number;
  /** Walking and running speed in m/s. */
  walk: number;
  run: number;
  /** Weapon id from weapons.ts, or '' for unarmed. */
  weapon: string;
  /** Aim error multiplier (1 = the weapon's own spread). */
  aimError: number;
  /** Seconds between trigger pulls / bursts. */
  reaction: number;
  /** Metres. */
  sightRange: number;
  fireRange: number;
  /** Chance to stand and fight instead of fleeing when attacked (civilians). */
  courage: number;
  cash: [number, number];
  dropWeaponChance: number;
  /** Relative odds in the ambient pedestrian mix. 0 = never spawns on its own. */
  ambientWeight: number;
  look: {
    shirts: string[];
    pants: string[];
    skins: string[];
    hairs: string[];
    hat: 'none' | 'cap' | 'helmet' | 'beanie';
    hatColor: string;
    /** Shoulder width multiplier. */
    build: number;
  };
}

const SKINS = ['#f0c9a4', '#e2b48c', '#c99670', '#f5d6ba', '#b98560'];
const HAIRS = ['#1c1611', '#3a2a1c', '#5a4632', '#8a7a66', '#0d0d0f', '#b9b2a6', '#6e3a1e'];

export const NPC_TYPES: NpcTypeDef[] = [
  {
    id: 'civilian', name: 'Pedestrian', brain: 'civilian', faction: 'civ',
    health: 60, walk: 1.5, run: 5.6, weapon: '', aimError: 1, reaction: 1, sightRange: 22, fireRange: 0, courage: 0.06,
    cash: [15, 90], dropWeaponChance: 0, ambientWeight: 10,
    look: {
      shirts: ['#c8473b', '#3f6fa8', '#e3ddcf', '#4c8a5a', '#d6a13a', '#7d5ea8', '#2e3440', '#d97a9b', '#58a6b3', '#8c8f96'],
      pants: ['#2c3446', '#3b3b3f', '#51443a', '#1e2530', '#6b7280'],
      skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#000000', build: 1,
    },
  },
  {
    id: 'pensioner', name: 'Pensioner', brain: 'civilian', faction: 'civ',
    health: 40, walk: 0.95, run: 3.2, weapon: '', aimError: 1, reaction: 1, sightRange: 18, fireRange: 0, courage: 0,
    cash: [5, 40], dropWeaponChance: 0, ambientWeight: 2.5,
    look: {
      shirts: ['#7b6d5c', '#5d6b5a', '#8a8578', '#6a5a66'], pants: ['#3d3a36', '#4a4640'],
      skins: SKINS, hairs: ['#d8d4cc', '#b9b2a6', '#e6e2da'], hat: 'cap', hatColor: '#5b5248', build: 0.95,
    },
  },
  {
    id: 'cabbie', name: 'Cab Driver', brain: 'civilian', faction: 'civ',
    health: 70, walk: 1.5, run: 5.2, weapon: '', aimError: 1, reaction: 1, sightRange: 20, fireRange: 0, courage: 0.3,
    cash: [60, 220], dropWeaponChance: 0, ambientWeight: 0,
    look: {
      shirts: ['#d9c9a0', '#8b7d62', '#3f4a59'], pants: ['#2a2d33', '#3d3a36'],
      skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#2b2b2b', build: 1.08,
    },
  },
  {
    id: 'tracksuit', name: 'Block Regular', brain: 'civilian', faction: 'civ',
    health: 85, walk: 1.6, run: 5.9, weapon: '', aimError: 1, reaction: 1, sightRange: 22, fireRange: 0, courage: 0.45,
    cash: [20, 140], dropWeaponChance: 0, ambientWeight: 2,
    look: {
      shirts: ['#15171c', '#1d2f57', '#5c1f1f', '#2f2f35'], pants: ['#14161a', '#1b2742'],
      skins: SKINS, hairs: ['#111111', '#2a2018'], hat: 'none', hatColor: '#000000', build: 1.1,
    },
  },
  {
    id: 'cop', name: 'Police Officer', brain: 'police', faction: 'police',
    health: 110, walk: 1.8, run: 6.3, weapon: 'pistol', aimError: 3.2, reaction: 0.75, sightRange: 46, fireRange: 24, courage: 1,
    cash: [20, 60], dropWeaponChance: 0.5, ambientWeight: 0,
    look: {
      shirts: ['#22325e'], pants: ['#141d38'], skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#101831', build: 1.08,
    },
  },
  {
    id: 'swat', name: 'SWAT Operator', brain: 'police', faction: 'police',
    health: 210, walk: 1.9, run: 6.0, weapon: 'smg', aimError: 3.4, reaction: 1.1, sightRange: 52, fireRange: 28, courage: 1,
    cash: [30, 90], dropWeaponChance: 0.7, ambientWeight: 0,
    look: {
      shirts: ['#151a22'], pants: ['#0f1319'], skins: SKINS, hairs: ['#111111'], hat: 'helmet', hatColor: '#0c0f14', build: 1.2,
    },
  },
  {
    id: 'thug', name: 'Crew Muscle', brain: 'hostile', faction: 'gang',
    health: 100, walk: 1.6, run: 5.8, weapon: 'pistol', aimError: 3.6, reaction: 0.85, sightRange: 30, fireRange: 20, courage: 1,
    cash: [80, 260], dropWeaponChance: 0.6, ambientWeight: 0,
    look: {
      shirts: ['#15171c', '#3b1d1d', '#27303d'], pants: ['#14161a', '#2a2420'],
      skins: SKINS, hairs: ['#111111', '#2a2018'], hat: 'beanie', hatColor: '#111318', build: 1.15,
    },
  },
  {
    id: 'thug_smg', name: 'Crew Gunner', brain: 'hostile', faction: 'gang',
    health: 110, walk: 1.6, run: 5.6, weapon: 'smg', aimError: 4.2, reaction: 1.25, sightRange: 32, fireRange: 22, courage: 1,
    cash: [120, 320], dropWeaponChance: 0.85, ambientWeight: 0,
    look: {
      shirts: ['#4a1620', '#1c1f27'], pants: ['#14161a'],
      skins: SKINS, hairs: ['#111111'], hat: 'none', hatColor: '#000000', build: 1.15,
    },
  },
  {
    id: 'thug_shotgun', name: 'Crew Enforcer', brain: 'hostile', faction: 'gang',
    health: 140, walk: 1.5, run: 5.2, weapon: 'shotgun', aimError: 1.6, reaction: 1.3, sightRange: 28, fireRange: 13, courage: 1,
    cash: [150, 380], dropWeaponChance: 0.9, ambientWeight: 0,
    look: {
      shirts: ['#2b2b30', '#3a2c1f'], pants: ['#1b1d22'],
      skins: SKINS, hairs: ['#1c1611'], hat: 'cap', hatColor: '#3a1414', build: 1.28,
    },
  },
  {
    id: 'boss', name: 'Crew Boss', brain: 'hostile', faction: 'gang',
    health: 220, walk: 1.5, run: 5.4, weapon: 'pistol', aimError: 2.4, reaction: 0.7, sightRange: 32, fireRange: 22, courage: 1,
    cash: [400, 700], dropWeaponChance: 1, ambientWeight: 0,
    look: {
      shirts: ['#7a1f2b'], pants: ['#111114'], skins: ['#e2b48c'], hairs: ['#0d0d0f'], hat: 'none', hatColor: '#000000', build: 1.3,
    },
  },
  {
    id: 'courier', name: 'Courier', brain: 'follower', faction: 'civ',
    health: 120, walk: 1.7, run: 6.2, weapon: '', aimError: 1, reaction: 1, sightRange: 30, fireRange: 0, courage: 0,
    cash: [0, 0], dropWeaponChance: 0, ambientWeight: 0,
    look: {
      shirts: ['#e56b1f'], pants: ['#1e2530'], skins: ['#f0c9a4'], hairs: ['#3a2a1c'], hat: 'cap', hatColor: '#e56b1f', build: 1,
    },
  },
  {
    id: 'contact', name: 'Contact', brain: 'contact', faction: 'civ',
    health: 150, walk: 1.4, run: 5, weapon: '', aimError: 1, reaction: 1, sightRange: 20, fireRange: 0, courage: 0,
    cash: [0, 0], dropWeaponChance: 0, ambientWeight: 0,
    look: {
      shirts: ['#3d3528'], pants: ['#22242a'], skins: ['#e2b48c'], hairs: ['#b9b2a6'], hat: 'cap', hatColor: '#2f2a22', build: 1.1,
    },
  },
];

export const NPC_BY_ID: Record<string, NpcTypeDef> = Object.fromEntries(NPC_TYPES.map((n) => [n.id, n]));
export const getNpcType = (id: string): NpcTypeDef => NPC_BY_ID[id] ?? NPC_TYPES[0]!;
