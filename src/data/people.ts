import { CHARACTER_BY_ID } from './characters';
import models from './peopleModels.json';

/**
 * Real people (boxes only with `?people=0`): rigged, textured bodies that
 * stand, walk, run and talk with recorded animation, in place of the boxes near the
 * camera. Made by `npm run build-people` (scripts/people/) into `public/people/`; what it
 * measured (triangles, bones, sizes, the speed each clip walks at) is `peopleModels.json`.
 * Drawn by `render/three/RealPeople.ts`; the simulation is the same either way.
 */

export type BodyId = keyof typeof models.bodies;
export type ClipId = keyof typeof models.clips;
/** What a person is doing, picked from how fast they move. */
export type Gait = 'idle' | 'walk' | 'run' | 'talk';

export interface RealPeopleDef {
  /** Where the files are served from (our own site). */
  dir: string;
  /** The groups (police, construction, child…) people of an NPC type are drawn from, by type id; `crowd` for every other type. */
  wears: Record<string, string[]>;
  crowd: string[];
  /** The players' heroes. */
  hero: BodyId;
  /** What a body of each group is called in the people lab (peoplelab.html), by its set (m / f). */
  groups: Record<string, { m?: string; f?: string }>;
  /** At most this many bodies kept loaded (a body is loaded when someone near first needs it); about 5.6 MB of GPU memory each at a 1024 atlas. */
  loaded: { computer: number; phone: number };
  /** The clip of each gait, by a body's animation set (m / f). */
  clips: Record<string, Record<Gait, ClipId>>;
  /** Slower than this (m/s): standing. */
  still: number;
  /** From this speed (m/s) a person runs, not walks; the two blend over `blend` m/s. */
  runFrom: number;
  blend: number;
  /** A clip is sped up or slowed to the speed of the feet, within these bounds. */
  minRate: number;
  maxRate: number;
  /** Seconds a change of gait takes. */
  fade: number;
  /** Real people within this many metres of the camera; boxes beyond. */
  near: { computer: number; phone: number };
  /** At most this many at once, nearest first. */
  max: { computer: number; phone: number };
  /** Within this many metres animated every frame; up to twice as far every 2nd, beyond every 3rd. */
  fullRate: number;
  /** Never more often than every this many frames (a phone: every 2nd, i.e. 30 times a second). */
  minEvery: { computer: number; phone: number };
  /** Size against life (1 = the model's own height). */
  scale: number;
  /** In a room. */
  indoorScale: number;
  /**
   * A file that would not load (a dropped line, a browser busy loading the city, a reload
   * in the middle of a deploy) is asked for again after `first` seconds, twice as long each
   * time, never more than `most` apart: never given up on, or one bad moment would leave
   * everyone a box until the page is loaded again.
   */
  retry: { first: number; most: number };
  /** The texture atlas (pixels): the hero's on a computer and a phone, and everyone else's (four times less memory than 2048). */
  atlas: { computer: number; phone: number; crowd: number };
  /**
   * Whether the crowd wears each body's light mesh (half its triangles, and less to
   * download: `light` in scripts/people/people.json). The hero, seen from a step away all
   * the time, always wears the whole one.
   */
  light: { computer: boolean; phone: boolean };
}

export const REAL_PEOPLE: RealPeopleDef = {
  dir: '/people/',
  wears: {
    cop: ['police'],
    firefighter: ['fire'],
    medic: ['medical'],
    courier: ['delivery'],
    pensioner: ['adult'],
    cabbie: ['adult'],
    tracksuit: ['adult', 'sports'],
    boss: ['adult', 'business'],
    crew: ['adult', 'sports'],
    contact: ['adult'],
    shopkeeper: ['business', 'adult'],
    burger_crew: ['chef', 'adult'],
  },
  crowd: ['adult', 'child', 'business', 'party', 'sports', 'construction', 'medical', 'gardener', 'pilot', 'security', 'wood'],
  hero: 'male_adult_01',
  groups: {
    adult: { m: 'Мъж', f: 'Жена' },
    child: { m: 'Момче', f: 'Момиче' },
    party: { f: 'Жена с рокля' },
    business: { m: 'Мъж с костюм', f: 'Жена с костюм' },
    chef: { f: 'Готвачка' },
    construction: { m: 'Строител', f: 'Строителка' },
    delivery: { m: 'Куриер' },
    fire: { m: 'Пожарникар', f: 'Пожарникарка' },
    gardener: { m: 'Градинар' },
    medical: { m: 'Лекар', f: 'Лекарка' },
    military: { m: 'Военен', f: 'Военна' },
    pilot: { m: 'Пилот', f: 'Пилотка' },
    police: { m: 'Полицай', f: 'Полицайка' },
    security: { m: 'Охранител', f: 'Охранителка' },
    sports: { m: 'Спортист', f: 'Спортистка' },
    wood: { m: 'Дървар' },
  },
  loaded: { computer: 32, phone: 16 },
  clips: {
    m: { idle: 'm_idle', walk: 'm_walk', run: 'm_run', talk: 'm_talk' },
    f: { idle: 'f_idle', walk: 'f_walk', run: 'f_run', talk: 'm_talk' },
  },
  still: 0.25,
  runFrom: 2.2,
  blend: 0.6,
  minRate: 0.6,
  maxRate: 1.8,
  fade: 0.25,
  near: { computer: 70, phone: 40 },
  max: { computer: 40, phone: 14 },
  fullRate: 18,
  minEvery: { computer: 1, phone: 2 },
  scale: 1.08,
  indoorScale: 1,
  retry: { first: 2, most: 60 },
  atlas: { computer: 2048, phone: 1024, crowd: 1024 },
  light: { computer: false, phone: true },
};

export const PEOPLE_MODELS = models;

const ALL = Object.keys(models.bodies) as BodyId[];
const byType = new Map<string, BodyId[]>();
/** The bodies people of an NPC type may wear (every body of its groups). */
export function bodiesFor(typeId: string): BodyId[] {
  let list = byType.get(typeId);
  if (!list) {
    const groups = REAL_PEOPLE.wears[typeId] ?? REAL_PEOPLE.crowd;
    list = ALL.filter((id) => groups.includes(models.bodies[id].group));
    byType.set(typeId, list.length ? list : ALL);
  }
  return byType.get(typeId)!;
}

/**
 * The body someone wears: a character the one they name (`wears`), or with a `body` of their
 * own always the same grown-up one; anyone else by their number.
 */
export function bodyOf(typeId: string, id: number, character: string): BodyId {
  const named = CHARACTER_BY_ID[character]?.wears;
  if (named && named in models.bodies) return named as BodyId;
  const own = CHARACTER_BY_ID[character]?.body;
  const list = own ? ALL.filter((b) => models.bodies[b].group === 'adult' && models.bodies[b].set === own) : bodiesFor(typeId);
  let k = id;
  if (own) {
    k = 0;
    for (const ch of character) k = (k * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return list[k % list.length]!;
}

/** What a body is called in the people lab: its group's word and its number ("Строител 3"). */
export function bodyLabel(id: BodyId): string {
  const m = models.bodies[id];
  const word = REAL_PEOPLE.groups[m.group]?.[m.set as 'm' | 'f'] ?? m.group;
  const n = /_(\d+)$/.exec(id)?.[1];
  return n ? `${word} ${Number(n)}` : word;
}
