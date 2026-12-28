/**
 * NPC TYPE REGISTRY — add an entry here to add a kind of person. `brain` selects one
 * of the engine AI behaviours (see `BRAINS` in entities/Npc.ts):
 *   civilian  wanders the pavements, runs from a scare (a horn, a car blowing up)
 *   police    pursues the player while wanted, to arrest them (never armed)
 *   follower  sticks with the player and rides along in vehicles
 *   contact   stands still and can be talked to
 *   runaway   runs from the player whose story they are in, as a game, until caught up with (`RUNAWAY`)
 *   walker    walks by the pavements to where the story sent them, and waits there
 * Nobody is armed and nobody can be hurt: the game is peaceful (owner, 2026-12-15).
 */
export interface NpcTypeDef {
  id: string;
  name: string;
  brain: 'civilian' | 'police' | 'follower' | 'contact' | 'runaway' | 'walker';
  /** Police report and chase you; a crew's own people never call them. */
  faction: 'civ' | 'police' | 'gang';
  /** Walking and running speed in m/s. */
  walk: number;
  run: number;
  /** How far they see you, in metres (police). */
  sightRange: number;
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
    /** Height multiplier (1 = average). */
    height?: number;
  };
}

/**
 * Someone who runs from the player, as a game (metres): they set off when the player comes
 * within `scare` and stop once `calm` away; `leash` from where they began they are out of
 * breath and only stand, so they can always be caught.
 */
export const RUNAWAY = { scare: 10, calm: 16, leash: 150 };
/** Someone sent walking somewhere walks at least this fast (m/s), whoever they are: a shuffle would never get there. */
export const WALKER = { least: 1.6 };

const SKINS = ['#f0c9a4', '#e2b48c', '#c99670', '#f5d6ba', '#b98560'];
const HAIRS = ['#1c1611', '#3a2a1c', '#5a4632', '#8a7a66', '#0d0d0f', '#b9b2a6', '#6e3a1e'];

export const NPC_TYPES: NpcTypeDef[] = [
  {
    id: 'civilian', name: 'Минувач', brain: 'civilian', faction: 'civ',
    walk: 1.5, run: 5.6, sightRange: 22, ambientWeight: 10,
    look: {
      shirts: ['#c8473b', '#3f6fa8', '#e3ddcf', '#4c8a5a', '#d6a13a', '#7d5ea8', '#2e3440', '#d97a9b', '#58a6b3', '#8c8f96'],
      pants: ['#2c3446', '#3b3b3f', '#51443a', '#1e2530', '#6b7280'],
      skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#000000', build: 1,
    },
  },
  {
    id: 'pensioner', name: 'Пенсионер', brain: 'civilian', faction: 'civ',
    walk: 0.95, run: 3.2, sightRange: 18, ambientWeight: 2.5,
    look: {
      shirts: ['#7b6d5c', '#5d6b5a', '#8a8578', '#6a5a66'], pants: ['#3d3a36', '#4a4640'],
      skins: SKINS, hairs: ['#d8d4cc', '#b9b2a6', '#e6e2da'], hat: 'cap', hatColor: '#5b5248', build: 0.95,
    },
  },
  {
    id: 'cabbie', name: 'Таксиджия', brain: 'civilian', faction: 'civ',
    walk: 1.5, run: 5.2, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#d9c9a0', '#8b7d62', '#3f4a59'], pants: ['#2a2d33', '#3d3a36'],
      skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#2b2b2b', build: 1.08,
    },
  },
  {
    id: 'tracksuit', name: 'Батко от блока', brain: 'civilian', faction: 'civ',
    walk: 1.6, run: 5.9, sightRange: 22, ambientWeight: 2,
    look: {
      shirts: ['#15171c', '#1d2f57', '#5c1f1f', '#2f2f35'], pants: ['#14161a', '#1b2742'],
      skins: SKINS, hairs: ['#111111', '#2a2018'], hat: 'none', hatColor: '#000000', build: 1.1,
    },
  },
  {
    // drives a fire engine (FIRE.brigade); pulled out of one, a passer-by like any other
    id: 'firefighter', name: 'Пожарникар', brain: 'civilian', faction: 'civ',
    walk: 1.6, run: 6, sightRange: 24, ambientWeight: 0,
    look: {
      shirts: ['#2b2f36'], pants: ['#2b2f36'], skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#c3161c', build: 1.1,
    },
  },
  {
    // drives an ambulance (AMBULANCE); pulled out of one, a passer-by like any other
    id: 'medic', name: 'Лекар от Спешна помощ', brain: 'civilian', faction: 'civ',
    walk: 1.6, run: 6, sightRange: 24, ambientWeight: 0,
    look: {
      shirts: ['#c8382f', '#d8d4cc'], pants: ['#c8382f'], skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#c8382f', build: 1,
    },
  },
  {
    id: 'cop', name: 'Полицай', brain: 'police', faction: 'police',
    walk: 1.8, run: 6.3, sightRange: 46, ambientWeight: 0,
    look: {
      shirts: ['#22325e'], pants: ['#141d38'], skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#101831', build: 1.08,
    },
  },
  {
    id: 'boss', name: 'Шефът на бандата', brain: 'contact', faction: 'gang',
    walk: 1.5, run: 5.4, sightRange: 32, ambientWeight: 0,
    look: {
      shirts: ['#7a1f2b'], pants: ['#111114'], skins: ['#e2b48c'], hairs: ['#0d0d0f'], hat: 'none', hatColor: '#000000', build: 1.3,
    },
  },
  {
    id: 'crew', name: 'Момче от бандата', brain: 'contact', faction: 'gang',
    walk: 1.6, run: 5.8, sightRange: 30, ambientWeight: 0,
    look: {
      shirts: ['#15171c', '#3b1d1d', '#27303d', '#4a1620'], pants: ['#14161a', '#2a2420'],
      skins: SKINS, hairs: ['#111111', '#2a2018'], hat: 'beanie', hatColor: '#111318', build: 1.15,
    },
  },
  {
    id: 'courier', name: 'Куриер', brain: 'follower', faction: 'civ',
    walk: 1.7, run: 6.2, sightRange: 30, ambientWeight: 0,
    look: {
      shirts: ['#e56b1f'], pants: ['#1e2530'], skins: ['#f0c9a4'], hairs: ['#3a2a1c'], hat: 'cap', hatColor: '#e56b1f', build: 1,
    },
  },
  {
    id: 'contact', name: 'Познат', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#3d3528'], pants: ['#22242a'], skins: ['#e2b48c'], hairs: ['#b9b2a6'], hat: 'cap', hatColor: '#2f2a22', build: 1.1,
    },
  },
  {
    // Пламен, who keeps the shop on Иван Абаджиев, as the owner described the character (2026-12-15)
    id: 'shopkeeper', name: 'Продавач', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#2c4a7a'], pants: ['#2a2a30'], skins: ['#e0b08a'], hairs: ['#3b2f27'], hat: 'none', hatColor: '#000000', build: 0.86, height: 1.1,
    },
  },
  {
    // the crews of the supermarkets (chains.ts), each in its chain's shirt
    id: 'lidl_crew', name: 'Служител', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#1d4fa8'], pants: ['#22252a'], skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#000000', build: 0.92,
    },
  },
  {
    id: 'kaufland_crew', name: 'Служител', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#d3212d'], pants: ['#22252a'], skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#000000', build: 0.92,
    },
  },
  {
    id: 'billa_crew', name: 'Служител', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#f2c21a'], pants: ['#22252a'], skins: SKINS, hairs: HAIRS, hat: 'none', hatColor: '#000000', build: 0.92,
    },
  },
  {
    // the crew of „Шосе Бургер“: a teal shirt and cap
    id: 'burger_crew', name: 'Служител', brain: 'contact', faction: 'civ',
    walk: 1.4, run: 5, sightRange: 20, ambientWeight: 0,
    look: {
      shirts: ['#0f5f5c'], pants: ['#22252a'], skins: SKINS, hairs: HAIRS, hat: 'cap', hatColor: '#ff8a1f', build: 0.92,
    },
  },
];

export const NPC_BY_ID: Record<string, NpcTypeDef> = Object.fromEntries(NPC_TYPES.map((n) => [n.id, n]));
export const getNpcType = (id: string): NpcTypeDef => NPC_BY_ID[id] ?? NPC_TYPES[0]!;
