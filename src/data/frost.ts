import type { ItemIcon } from './items';

/**
 * FROST — snowballs and frost blasters: they chill and freeze people for a few seconds and
 * never hurt them (the owner, 2026-12-20: `docs/decisions.md`, **Frost, not weapons**; the
 * plan: `docs/tasks/frost.md`). What a body's cold does is `entities/frost.ts`, the shots
 * `systems/Shots.ts`, a player's throwers `game/Arsenal.ts`. Metres and seconds.
 */

/** How cold works on every body. */
export const FROST = {
  /** Cold slows: speed × (1 − slow × cold). */
  slow: 0.6,
  /** Cold drains by itself so much a second, once not hit for `thawAfter` seconds. */
  thaw: 0.35,
  thawAfter: 1.2,
  /** Thawed out of a freeze: the cold left, and the seconds nobody can freeze them again. */
  leftCold: 0.35,
  immune: 3,
  /** A frozen player's press of jump or use takes so many seconds off the freeze. */
  breakOut: 0.35,
  /** A shot hits a body it passes within the body's radius plus this (generous: the target moves). */
  reach: 0.35,
  /** A body is hit only up to this height (a ball over the head flies on). */
  tall: 2.1,
  /** Gravity on a thrown shot (m/s²): a little less than the Earth's, the arc reads well. */
  gravity: 8,
  /** Where shots leave the hand (m above the ground), and how far a burst's snow sprays. */
  hand: 1.45,
  /** What is thrown at someone flies at their chest (m above the ground). */
  chest: 1.1,
  splash: 0.9,
} as const;

/** A thrower of frost: a snowball, a blaster (`THROWERS`). */
export interface ThrowerDef {
  id: string;
  /** Its name, as the player reads it. */
  name: string;
  /** `throw`: an arc, lobbed at where the player aims; `blast`: straight, at the height of a chest. */
  kind: 'throw' | 'blast';
  /** Shots a second at most, and whether holding the trigger keeps firing (else one a press). */
  rate: number;
  auto: boolean;
  /** Seconds the arm goes back before a throw leaves the hand (0: a blaster, at once). */
  windup: number;
  /** m/s, and the furthest it flies (m). */
  speed: number;
  range: number;
  /** Cold a hit adds (1: frozen at once), and how long one frozen by it stays frozen (s). */
  cold: number;
  freeze: number;
  /** Shots fired at once, spread over so many radians. */
  pellets: number;
  spread: number;
  /** Shots in a load, and seconds to make one more while not firing. */
  load: number;
  reload: number;
  /** The shot's size (m) and colour. */
  size: number;
  color: string;
  /** Bursting, it chills everyone within so many metres (a bomb); 0: only what it hits. */
  zone: number;
  /** What a shop asks for it (0: never sold: everyone has it, or only officers carry it), and what it says it does. */
  price: number;
  blurb: string;
  /** Landing on the ground, it leaves a patch of ice so many metres wide (0: none): cars on it slide (`ICE`). */
  ice?: number;
  /** Hitting a car no player drives, it freezes its engine for so many seconds (0: none). */
  engine?: number;
  /** How it is drawn in the hand: none (a snowball), or a blaster's body, barrel and glow. */
  blaster?: { body: string; glow: string; long: number };
  /** Only officers carry it: no player can have one (`ITEMS` in items.ts leaves it out). */
  service?: boolean;
}

export const THROWERS: ThrowerDef[] = [
  {
    id: 'snowball', name: 'Снежна топка', kind: 'throw', windup: 0.24, rate: 2.6, auto: true, speed: 19, range: 32,
    cold: 0.5, freeze: 4, pellets: 1, spread: 0, load: 6, reload: 0.55, size: 0.22, color: '#f4fbff', zone: 0, price: 0, blurb: 'винаги са с теб и не свършват',
  },
  // ---- frost blasters: toys of ice and glass, sold at Пламен's (src/data/shops.ts)
  {
    id: 'flake', name: 'Снежинка', kind: 'blast', windup: 0, rate: 4, auto: false, speed: 40, range: 36,
    cold: 0.55, freeze: 3.5, pellets: 1, spread: 0, load: 8, reload: 0.4, size: 0.13, color: '#7fe3ff', zone: 0, price: 450, blurb: 'един точен изстрел',
    blaster: { body: '#e8f7ff', glow: '#3fd0ff', long: 0.32 },
  },
  {
    id: 'blizzard', name: 'Виелица', kind: 'blast', windup: 0, rate: 11, auto: true, speed: 46, range: 32,
    cold: 0.15, freeze: 3, pellets: 1, spread: 0, load: 40, reload: 0.09, size: 0.09, color: '#b4f2ff', zone: 0, price: 1600, blurb: 'та-та-та, малко студ всеки',
    blaster: { body: '#d8f0ff', glow: '#7af0ff', long: 0.55 },
  },
  {
    id: 'avalanche', name: 'Лавина', kind: 'blast', windup: 0, rate: 1.4, auto: false, speed: 30, range: 13,
    cold: 0.4, freeze: 4, pellets: 7, spread: 0.5, load: 4, reload: 0.9, size: 0.11, color: '#dff7ff', zone: 0, price: 1200, blurb: 'ветрило от лед отблизо',
    blaster: { body: '#f2fbff', glow: '#9fe8ff', long: 0.5 },
  },
  {
    id: 'iceberg', name: 'Айсберг', kind: 'blast', windup: 0, rate: 0.8, auto: false, speed: 75, range: 70,
    cold: 1, freeze: 7, pellets: 1, spread: 0, load: 3, reload: 1.6, size: 0.2, color: '#4cc3ff', zone: 0, price: 2600, blurb: 'далеч и бавно, дълго замразява', ice: 1.6, engine: 4,
    blaster: { body: '#c9ecff', glow: '#1fa8ff', long: 0.75 },
  },
  // ---- what officers carry (never sold): a shorter freeze, enough to put the cuffs on
  {
    id: 'police_frost', name: 'Полицейски лед', kind: 'blast', windup: 0, rate: 1, auto: false, speed: 30, range: 20,
    cold: 0.5, freeze: 2.4, pellets: 1, spread: 0, load: 99, reload: 1, size: 0.12, color: '#6fa8ff', zone: 0, price: 0, blurb: '', service: true,
    blaster: { body: '#e3ecff', glow: '#4d8dff', long: 0.4 },
  },
  {
    id: 'snowbomb', name: 'Снежна бомба', kind: 'throw', windup: 0.36, rate: 0.7, auto: false, speed: 16, range: 26,
    cold: 1, freeze: 5, pellets: 1, spread: 0, load: 2, reload: 6, size: 0.34, color: '#ffffff', zone: 4.5, price: 900, blurb: 'замразява всички наоколо', ice: 4,
  },
];

/**
 * A patch of ice on the road (`systems/Ice.ts`): it lasts `lasts` seconds and melts away
 * over the last `melt`, at most `most` at once in the world (the oldest go first). On it a
 * car keeps `grip` of its tyres' sideways grip, `pull` of its engine's and `brake` of its
 * brakes', and rolls on with `coast` of its usual slowing down: it slides.
 */
export const ICE = { lasts: 30, melt: 4, most: 24, edge: 0.6, grip: 0.12, pull: 0.3, brake: 0.25, coast: 0.25 };

/** A banana's peel on the road (`data/food.ts`), as slippery as ice: it lasts so long (s), and turns a car over it so hard (rad/s²), wholly from `full` m/s on. `most` lie in the world at once, apart from the ice. */
export const PEEL = { most: 40, lasts: 90, twist: 14, full: 9 };

/**
 * Officers on foot freeze a wanted player they see, from `stars` stars on, within `range`
 * metres (not closer than `near`: there they just put the cuffs on), one shot every
 * `every` seconds (from..to, each officer their own). They hold it out while they see them,
 * and `keepOut` seconds after. A player in a car is left alone.
 */
export const POLICE_FROST = { thrower: 'police_frost', stars: 2, range: 18, near: 2.5, every: [1.1, 2] as const, keepOut: 1.5 };

/**
 * What keeps a player warm, sold at Пламен's: worn for good, or a cup at a time (the `warm`
 * intent drinks one). Each is an item (`ITEMS` in items.ts), kept by `game/Inventory.ts`.
 */
export interface GearDef {
  id: string;
  name: string;
  blurb: string;
  price: number;
  /** How its card in the inventory is drawn. */
  icon: ItemIcon;
  /** Of a hit's cold, how much gets through (a jacket). */
  coldTaken?: number;
  /** How much faster they thaw (a heater). */
  warmth?: number;
  /** Cold does not slow their own throwing (gloves). */
  steady?: boolean;
  /** Drunk at once with the `warm` intent: thawed, and a moment nobody can freeze them (a cup of cocoa). */
  cup?: boolean;
}

export const GEAR: GearDef[] = [
  { id: 'jacket', name: 'Термо яке', blurb: 'студът минава наполовина', price: 600, coldTaken: 0.55, icon: { shape: 'jacket', color: '#ff7a3d' } },
  { id: 'heater', name: 'Грейка', blurb: 'размразяваш се двойно по-бързо', price: 500, warmth: 2, icon: { shape: 'vest', color: '#ffc233' } },
  { id: 'gloves', name: 'Ръкавици', blurb: 'студът не ти пречи да стреляш', price: 400, steady: true, icon: { shape: 'gloves', color: '#ff5d8f' } },
  { id: 'cocoa', name: 'Горещ шоколад', blurb: 'една чаша: размразява на мига', price: 40, cup: true, icon: { shape: 'cup', color: '#c98a5a' } },
];

/**
 * Гоненица на замръзване (`systems/FreezeTag.ts`): started by a player who plays with ice,
 * with every other who does within `reach` metres (at least `min` players), split into two
 * teams. A player frozen in a round stays frozen until a teammate on foot comes within
 * `touch` metres; a team all frozen loses; a round lasts at most `lasts` seconds. Each team's
 * colour on the names and the HUD: `colors`.
 */
export const FREEZE_TAG = { reach: 120, min: 2, touch: 1.6, lasts: 300, colors: ['#7fc8ff', '#ff8a8a'] as const };

/** The thrower everyone has from the start. */
export const FIRST_THROWER = 'snowball';

const BY_ID = new Map(THROWERS.map((t) => [t.id, t]));
export function getThrower(id: string): ThrowerDef {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`no thrower ${id}`);
  return t;
}
export const isThrower = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);
