/**
 * WEAPON REGISTRY — add an entry here to add a weapon. No engine changes needed:
 * the HUD slot, key binding (slot number), projectile, audio and held sprite all
 * come from this data.
 */
export interface ShotSound {
  /** Noise burst length in seconds and its low-pass cutoff (Hz). */
  noise: number;
  filter: number;
  /** Pitched body of the shot: start → end frequency (Hz). */
  tone: number;
  toneEnd: number;
  gain: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  /** Number key that selects it (1–9). */
  slot: number;
  kind: 'melee' | 'gun' | 'launcher';
  damage: number;
  /** Seconds between shots. */
  fireInterval: number;
  auto: boolean;
  /** 0 = no ammo needed. */
  magSize: number;
  reloadTime: number;
  /** Reserve rounds granted when the weapon is first picked up. */
  pickupAmmo: number;
  pellets: number;
  /** Half-angle of the firing cone in radians, plus growth per shot. */
  spread: number;
  bloom: number;
  /** Metres per second / metres. */
  bulletSpeed: number;
  range: number;
  /** Impulse given to whoever is hit (m/s). */
  knockback: number;
  /** Camera feedback. */
  recoil: number;
  shake: number;
  /** May be fired from the driver's seat. */
  driveBy: boolean;
  /** 0..1 — how far witnesses hear it. */
  loudness: number;
  projectile: 'none' | 'bullet' | 'pellet' | 'rocket';
  explosion?: { radius: number; damage: number };
  headshotChance: number;
  casing: 'none' | 'brass' | 'shell';
  muzzleFlash: number;
  sound: ShotSound;
  /** Top-down sprite in the character's hands (metres). */
  held: { length: number; width: number; color: string; twoHanded: boolean };
  /** HUD silhouette, drawn from primitives. */
  icon: { barrel: number; body: number; stock: boolean; mag: boolean; tube: boolean; color: string };
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'fists', name: 'Fists', slot: 1, kind: 'melee',
    damage: 22, fireInterval: 0.34, auto: true, magSize: 0, reloadTime: 0, pickupAmmo: 0,
    pellets: 0, spread: 0.9, bloom: 0, bulletSpeed: 0, range: 1.5, knockback: 5,
    recoil: 0, shake: 0.08, driveBy: false, loudness: 0, projectile: 'none', headshotChance: 0,
    casing: 'none', muzzleFlash: 0,
    sound: { noise: 0.05, filter: 900, tone: 150, toneEnd: 60, gain: 0.5 },
    held: { length: 0, width: 0, color: '#000000', twoHanded: false },
    icon: { barrel: 0, body: 0, stock: false, mag: false, tube: false, color: '#e8c39e' },
  },
  {
    id: 'pistol', name: '9mm Makarov', slot: 2, kind: 'gun',
    damage: 34, fireInterval: 0.27, auto: false, magSize: 8, reloadTime: 1.1, pickupAmmo: 48,
    pellets: 1, spread: 0.018, bloom: 0.02, bulletSpeed: 70, range: 46, knockback: 1.5,
    recoil: 3, shake: 0.1, driveBy: false, loudness: 0.7, projectile: 'bullet', headshotChance: 0.14,
    casing: 'brass', muzzleFlash: 0.8,
    sound: { noise: 0.09, filter: 5200, tone: 420, toneEnd: 110, gain: 0.7 },
    held: { length: 0.42, width: 0.11, color: '#2b2d33', twoHanded: false },
    icon: { barrel: 0.5, body: 0.34, stock: false, mag: false, tube: false, color: '#c9ced8' },
  },
  {
    id: 'smg', name: 'Micro-SMG', slot: 3, kind: 'gun',
    damage: 17, fireInterval: 0.075, auto: true, magSize: 32, reloadTime: 1.5, pickupAmmo: 160,
    pellets: 1, spread: 0.05, bloom: 0.012, bulletSpeed: 66, range: 38, knockback: 0.8,
    recoil: 2.2, shake: 0.07, driveBy: true, loudness: 0.8, projectile: 'bullet', headshotChance: 0.04,
    casing: 'brass', muzzleFlash: 0.7,
    sound: { noise: 0.06, filter: 6400, tone: 520, toneEnd: 160, gain: 0.55 },
    held: { length: 0.52, width: 0.13, color: '#1f2126', twoHanded: false },
    icon: { barrel: 0.42, body: 0.5, stock: false, mag: true, tube: false, color: '#aeb6c4' },
  },
  {
    id: 'shotgun', name: 'Pump Shotgun', slot: 4, kind: 'gun',
    damage: 16, fireInterval: 0.85, auto: false, magSize: 6, reloadTime: 2.2, pickupAmmo: 30,
    pellets: 8, spread: 0.15, bloom: 0, bulletSpeed: 58, range: 20, knockback: 9,
    recoil: 9, shake: 0.3, driveBy: false, loudness: 1, projectile: 'pellet', headshotChance: 0.03,
    casing: 'shell', muzzleFlash: 1.4,
    sound: { noise: 0.22, filter: 3200, tone: 190, toneEnd: 50, gain: 1 },
    held: { length: 0.98, width: 0.12, color: '#4a3424', twoHanded: true },
    icon: { barrel: 0.8, body: 0.5, stock: true, mag: false, tube: false, color: '#c79a66' },
  },
  {
    id: 'rpg', name: 'RPG-7', slot: 5, kind: 'launcher',
    damage: 60, fireInterval: 1.6, auto: false, magSize: 1, reloadTime: 2.4, pickupAmmo: 4,
    pellets: 1, spread: 0.01, bloom: 0, bulletSpeed: 30, range: 70, knockback: 4,
    recoil: 13, shake: 0.4, driveBy: false, loudness: 1, projectile: 'rocket',
    explosion: { radius: 7.5, damage: 240 }, headshotChance: 0,
    casing: 'none', muzzleFlash: 1.8,
    sound: { noise: 0.5, filter: 1500, tone: 240, toneEnd: 70, gain: 0.9 },
    held: { length: 1.25, width: 0.16, color: '#4c5540', twoHanded: true },
    icon: { barrel: 1, body: 0.3, stock: false, mag: false, tube: true, color: '#9fb07a' },
  },
];

export const WEAPON_BY_ID: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const getWeapon = (id: string): WeaponDef => WEAPON_BY_ID[id] ?? WEAPONS[0]!;
/** Bare hands (or whatever the first melee entry is): what an unarmed person swings. */
export const MELEE_WEAPON: WeaponDef = WEAPONS.find((w) => w.kind === 'melee') ?? WEAPONS[0]!;
