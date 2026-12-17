import models from './peopleModels.json';

/**
 * Real people (a prototype, shown only with `?people=1`): rigged, textured bodies that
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
  /** The bodies people of an NPC type may have, by type id; `crowd` for every other type. */
  bodies: Record<string, BodyId[]>;
  crowd: BodyId[];
  /** The players' heroes. */
  hero: BodyId;
  /** What each body is called in the people lab (peoplelab.html). */
  labels: Record<BodyId, string>;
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
  /** The texture atlas: computer and phone sizes (pixels). */
  atlas: { computer: number; phone: number };
}

export const REAL_PEOPLE: RealPeopleDef = {
  dir: '/people/',
  bodies: {
    cop: ['business_male'],
    pensioner: ['male_adult', 'female_adult'],
    shopkeeper: ['female_adult'],
    burger_crew: ['female_adult', 'male_adult'],
  },
  crowd: ['male_adult', 'female_adult', 'business_male', 'girl', 'female_adult', 'male_adult'],
  hero: 'male_adult',
  labels: { male_adult: 'Мъж', female_adult: 'Жена', business_male: 'Мъж с костюм', girl: 'Момиче' },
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
  atlas: { computer: 2048, phone: 1024 },
};

export const PEOPLE_MODELS = models;
