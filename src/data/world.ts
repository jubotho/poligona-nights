import type { AnchorSpec } from '../world/WorldMap';
import { ARMOR_CACHE, SHOTGUN_CACHE, SMG_CACHE } from './dialogs';

/** PICKUP REGISTRY — things lying in the world. Add an entry to add a pickup kind. */
export interface PickupDef {
  id: string;
  label: string;
  color: string;
  glyph: 'cross' | 'shield' | 'cash' | 'gun' | 'bag';
  effect:
    | { type: 'health'; amount: number }
    | { type: 'armor'; amount: number }
    | { type: 'cash'; min: number; max: number }
    | { type: 'weapon'; weapon: string; ammo: number }
    | { type: 'quest' };
  /** Seconds until it reappears; 0 = one-off. */
  respawn: number;
}

export const PICKUPS: PickupDef[] = [
  { id: 'medkit', label: 'First aid', color: '#ff4d5e', glyph: 'cross', effect: { type: 'health', amount: 60 }, respawn: 75 },
  { id: 'armor', label: 'Body armour', color: '#4d8dff', glyph: 'shield', effect: { type: 'armor', amount: 100 }, respawn: 120 },
  { id: 'cash', label: 'Cash', color: '#7ee081', glyph: 'cash', effect: { type: 'cash', min: 20, max: 120 }, respawn: 0 },
  { id: 'cash_big', label: 'Cash roll', color: '#7ee081', glyph: 'cash', effect: { type: 'cash', min: 300, max: 600 }, respawn: 180 },
  { id: 'w_pistol', label: '9mm Makarov', color: '#ffc233', glyph: 'gun', effect: { type: 'weapon', weapon: 'pistol', ammo: 32 }, respawn: 60 },
  { id: 'w_smg', label: 'Micro-SMG', color: '#ffc233', glyph: 'gun', effect: { type: 'weapon', weapon: 'smg', ammo: 96 }, respawn: 90 },
  { id: 'w_shotgun', label: 'Pump Shotgun', color: '#ffc233', glyph: 'gun', effect: { type: 'weapon', weapon: 'shotgun', ammo: 18 }, respawn: 90 },
  { id: 'w_rpg', label: 'RPG-7', color: '#ff8a3d', glyph: 'gun', effect: { type: 'weapon', weapon: 'rpg', ammo: 3 }, respawn: 150 },
  { id: 'stash', label: 'Block-fund stash', color: '#ff2e88', glyph: 'bag', effect: { type: 'quest' }, respawn: 0 },
];
export const PICKUP_BY_ID: Record<string, PickupDef> = Object.fromEntries(PICKUPS.map((p) => [p.id, p]));
/** The pickup that hands out a given weapon, if the registry has one. */
export const weaponPickup = (weaponId: string): PickupDef | undefined =>
  PICKUPS.find((p) => p.effect.type === 'weapon' && p.effect.weapon === weaponId);

const rel = (u: number, v: number, snap: AnchorSpec['snap'] = 'curb'): AnchorSpec => ({ kind: 'rel', u, v, snap });

/** World setup: spawn points, fixed pickups and ambient population — all by anchor. */
export const WORLD_CONFIG = {
  title: 'POLIGONA NIGHTS',
  /** The home district's name; elsewhere the HUD names the nearest mapped neighbourhood. */
  district: 'кв. Полигона',
  city: 'София',
  /**
   * A new game starts on ул. „Иван Абаджиев“ in front of бл. 55, a few steps past its
   * corner: the camera looks north, so from there the block stands in view, not in the way.
   */
  playerStart: {
    kind: 'near', dist: 36, bearing: 69, snap: 'curb',
    of: { kind: 'landmark', name: 'бл. 55', snap: 'none', fallback: { kind: 'road', name: 'Иван Абаджиев', t: 0.55, snap: 'curb', fallback: rel(0.5, 0.5) } },
  } as AnchorSpec,
  /** Where you wake up after dying / being arrested (real hospital and square). */
  hospital: { kind: 'landmark', name: 'СБАЛОБ|Очна Болница', snap: 'curb', fallback: rel(0.3, 0.62) } as AnchorSpec,
  policeStation: { kind: 'landmark', name: 'пл. Тракия', snap: 'curb', fallback: rel(0.1, 0.65) } as AnchorSpec,
  startingCash: 250,
  /** The last entry is the weapon in hand when a new game starts. */
  startingWeapons: [
    { weapon: 'fists', ammo: 0 },
    { weapon: 'pistol', ammo: 40 },
  ],
  /**
   * The family car, parked by the kerb where the game starts. It is yours (driving off in it
   * is no theft), it is never cleared away, and a new one is waiting here after a wreck.
   */
  starterVehicle: {
    vehicle: 'xtrail',
    at: {
      kind: 'near', dist: 32, bearing: 62, snap: 'park',
      of: { kind: 'landmark', name: 'бл. 55', snap: 'none', fallback: { kind: 'road', name: 'Иван Абаджиев', t: 0.55, snap: 'park', fallback: rel(0.5, 0.5) } },
    } as AnchorSpec,
  },
  /** Pickup dropped by people who are carrying cash. */
  lootPickup: 'cash',
  playerLook: { shirt: '#c8473b', pants: '#27303d', skin: '#e2b48c', hair: '#2a2018', hat: 'none', hatColor: '#000000', build: 1.08 },
  pickups: [
    { pickup: 'medkit', at: { kind: 'landmark', name: 'Галантус', snap: 'curb', fallback: rel(0.06, 0.6) } },
    { pickup: 'medkit', at: { kind: 'landmark', name: 'Кардиопревент', snap: 'curb', fallback: rel(0.32, 0.66) } },
    { pickup: 'medkit', at: { kind: 'road', name: 'Капитан Димитър Списаревски', t: 0.5, snap: 'curb', fallback: rel(0.7, 0.1) } },
    { pickup: 'medkit', at: { kind: 'road', name: 'Михаил Тенев', t: 0.5, snap: 'curb', fallback: rel(0.7, 0.85) } },
    { pickup: 'w_pistol', at: { kind: 'road', name: 'Петър Протич', t: 0.25, snap: 'curb', fallback: rel(0.45, 0.6) } },
    { pickup: 'w_pistol', at: { kind: 'road', name: 'Усмивка', t: 0.5, snap: 'curb', fallback: rel(0.1, 0.85) } },
    { pickup: 'w_smg', at: SMG_CACHE },
    { pickup: 'w_shotgun', at: SHOTGUN_CACHE },
    { pickup: 'armor', at: ARMOR_CACHE },
    { pickup: 'armor', at: { kind: 'road', name: 'Ген. Йордан Венедиков', t: 0.5, snap: 'curb', fallback: rel(0.12, 0.2) } },
    { pickup: 'w_rpg', at: { kind: 'landmark', name: 'Амарант 2003', snap: 'yard', fallback: rel(0.8, 0.55, 'yard') } },
    { pickup: 'cash_big', at: { kind: 'landmark', name: 'Tavex', snap: 'curb', fallback: rel(0.5, 0.88) } },
    { pickup: 'cash_big', at: { kind: 'landmark', name: 'Rotto', snap: 'curb', fallback: rel(0.15, 0.88) } },
  ] as { pickup: string; at: AnchorSpec }[],
  ambient: {
    /** Moving cars / parked cars / pedestrians kept alive around the player. */
    traffic: 8,
    parked: 10,
    pedestrians: 12,
    /**
     * Where the aerial photos show parked cars (`public/imagery/cars.json`), every one of
     * them within this many metres gets a car, nearest first, up to `photoParkedMax`.
     */
    photoParkedRadius: 75,
    photoParkedMax: 45,
  },
  /** Fraction of cash lost when wiped out / arrested. */
  deathCashLoss: 0.1,
  bustCashLoss: 0.15,
};
