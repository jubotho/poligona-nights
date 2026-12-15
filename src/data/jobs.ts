import type { QuestStepDef } from './quests';
import type { PhaseId } from './timeOfDay';
import type { AnchorSpec } from '../world/WorldMap';

/**
 * JOB REGISTRY — small jobs for people the player meets on the street: someone waves,
 * the player talks to them and says yes or no. Each template is a skeleton; the job
 * generator (`systems/JobGenerator.ts`) fills it in from the real map (the mapped places
 * of the kinds it names, so far from each other), picks one of its variants and one of
 * each list of lines, from the game's seed. Add a template or a variant to add a job.
 *
 * In a template's steps `$to` is one of its places (`$giver`: where the person
 * stands) and `@thing` a tag of that job alone (`@giver`: the person). In any text
 * `{to}` is that place's name as the player reads it, `{name}` the person's name,
 * `{who}` their character id, `{item}` the thing, `{reward}` the pay and `{limit}` the
 * time allowed; `{place}` and `{time}` are left for the quest's objective line.
 */
type Slot = `$${string}`;
/** A quest step written with slots in place of anchors. */
export type Templated<T> = T extends AnchorSpec
  ? AnchorSpec | Slot
  : T extends readonly (infer U)[]
    ? Templated<U>[]
    : T extends object
      ? { [K in keyof T]: Templated<T[K]> }
      : T;
export type JobStep = Templated<QuestStepDef>;

/** One of the mapped places of these kinds, between `min` and `max` metres from another place of the job. */
export interface JobPlace {
  /** Kinds of mapped places it may be (as OSM tags them: bus_stop, pharmacy, block…). */
  kinds: string[];
  /** The place it is measured from ('giver': where the person stands). */
  from: string;
  min: number;
  max: number;
  snap?: AnchorSpec['snap'];
}

/** A spot round another place that is not itself a mapped place (where a lost thing lies). */
export interface JobSpot {
  around: string;
  min: number;
  max: number;
  snap?: AnchorSpec['snap'];
}

export interface JobVariant {
  /** Relative odds among the template's variants. */
  weight: number;
  /** Places of its own, or ones that replace the template's of the same name. */
  places?: Record<string, JobPlace | JobSpot>;
  /** What the person says when asking (one is picked). */
  ask: string[];
  steps: JobStep[];
  completeText: string[];
  /** Pays this many times the template's reward. */
  pay?: number;
  /**
   * Seconds for the whole job: `base` plus `perKm` for each kilometre of the way, shown
   * with `{time}`. Without one it gets `ENCOUNTERS.giveUp`, unshown: a job that gets
   * stuck (a passenger behind a fence) must end, or no payphone would ring again.
   */
  limit?: { base: number; perKm: number };
}

export interface JobTemplate {
  id: string;
  /** Relative odds of meeting this job. */
  weight: number;
  /** Parts of the day it is met in; all of them when left out. */
  phases?: PhaseId[];
  /** Who asks (an NPC type and the character who speaks), and the kinds of places they stand at. */
  giver: { who: { npc: string; character: string }[]; at: string[] };
  places: Record<string, JobPlace | JobSpot>;
  /** Things the job is about, for `{item}`. */
  items?: string[];
  title: string[];
  tagline: string[];
  /** The player's two answers. */
  yes: string;
  no: string;
  /** Said when the player agrees, and when they say no. */
  thanks: string[];
  bye: string[];
  failText: string[];
  /** Pay: `base` plus `perKm` for each kilometre of the way, rounded to tens. */
  reward: { base: number; perKm: number };
  variants: JobVariant[];
}

/** Meeting people who have a job for you. */
export const ENCOUNTERS = {
  /** Seconds of play before the first, and between one and the next (a random span). */
  first: 35,
  every: [40, 80] as [number, number],
  /** How far from the player someone stands when they appear, in metres (out of sight). */
  spawn: { min: 45, max: 140 },
  /** They give up when the player is this far away, or after this many seconds. */
  leaveAt: 300,
  wait: 180,
  /** Seconds a job without a time of its own lasts before the person gives up on you. */
  giveUp: { base: 300, perKm: 240 },
  /** Metres kept from payphones and doors, so that F there still answers or goes in. */
  clear: 14,
  /** Shown on the minimap only this close, in metres: you come across them, the map does not lead you. */
  minimap: 70,
};

/** The mark over someone who has a job for you, in 3D and on the minimap. */
export const JOB_MARK = { color: '#ffd23a' };

/**
 * The word a kind of place is called by, put before its mapped name in the lines
 * (`спирка „Дружба“`). Kinds left out are read by their name alone (`бл. 12`).
 */
export const PLACE_WORDS: Record<string, string> = {
  bus_stop: 'спирка',
  pharmacy: 'аптека',
  supermarket: 'магазин',
  convenience: 'магазин',
  bakery: 'фурна',
  restaurant: 'ресторант',
  cafe: 'кафе',
  pastry: 'сладкарница',
  fuel: 'бензиностанция',
  car_wash: 'автомивка',
  charging_station: 'зарядна станция',
  parcel_locker: 'автомат',
  post_office: 'офис',
  clinic: 'клиника',
  hospital: 'болница',
};

const SHOPS_AND_STOPS = ['bus_stop', 'pharmacy', 'supermarket', 'convenience', 'bakery', 'clinic', 'post_office'];
const FOOD = ['restaurant', 'fast_food', 'bakery', 'pastry', 'cafe'];
// bus stops are named after blocks and boulevards; charging stations mostly in English, so not these
const CHECKPOINTS = ['bus_stop', 'fuel', 'square'];

export const JOB_TEMPLATES: JobTemplate[] = [
  {
    id: 'ride_home',
    weight: 3,
    giver: { who: [{ npc: 'pensioner', character: 'baba_pena' }, { npc: 'pensioner', character: 'dyado_kolyo' }], at: SHOPS_AND_STOPS },
    places: { to: { kinds: ['block'], from: 'giver', min: 250, max: 900, snap: 'curb' } },
    title: ['Ще ме закараш ли?', 'До вкъщи'],
    tagline: ['Торбите са тежки, а автобусът пак закъснява.', 'Пет минути с кола, половин час пеша.'],
    yes: 'Качвай се',
    no: 'Не мога сега',
    thanks: ['Ти си злато! Чакай да си взема торбите.', 'Ех, бог да те поживи. Тръгваме.'],
    bye: ['Нищо, ще почакам автобуса.', 'Добре, добре. Младите все бързат.'],
    failText: ['{name} си хвана автобуса.'],
    reward: { base: 120, perKm: 180 },
    variants: [
      {
        weight: 3,
        ask: [
          'Миличко, ще ме закараш ли до {to}? Автобусът пак го няма, а торбите са тежки. Ще ти дам {reward}.',
          'Ох, краката ме болят. Живея в {to} — ще ме метнеш ли? Имам {reward} за бензина.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 8, withNpc: '@giver',
            text: 'Закарай {name} до {place}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Пристигнахме! Ето, за бензина. И карай внимателно.', 'Благодаря ти, миличко. Като внуче си ми.'],
      },
      {
        // in a hurry: the doctor will not wait
        weight: 1,
        places: { to: { kinds: ['hospital', 'clinic'], from: 'giver', min: 300, max: 1000, snap: 'curb' } },
        ask: ['Имам час при лекаря в {to} след малко, а закъснявам! Ако ме закараш навреме, ще ти дам {reward}.'],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver',
            text: 'Закарай {name} до {place} навреме — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Точно навреме! Докторът даже не забеляза, че тичах.'],
        pay: 1.6,
        limit: { base: 50, perKm: 110 },
      },
      {
        // changes their mind on the way
        weight: 1,
        places: { to2: { kinds: ['block'], from: 'to', min: 200, max: 600, snap: 'curb' } },
        ask: ['Ще ме закараш ли до {to}? Ще ти дам {reward}, честна дума.'],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 8, withNpc: '@giver',
            text: 'Закарай {name} до {place}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'message', from: '{who}', text: 'Ой, чакай! Сетих се, че днес съм на гости у дъщеря ми — на {to2}. Ще те черпя отгоре!' }],
          },
          {
            type: 'DELIVER_VEHICLE', at: '$to2', radius: 8, withNpc: '@giver',
            text: 'Карай {name} до {place}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Извинявай за обиколката. Ето, ей толкова отгоре — заслужи си ги.'],
        pay: 1.5,
      },
    ],
  },
  {
    id: 'hot_delivery',
    weight: 2,
    giver: { who: [{ npc: 'civilian', character: 'misho' }], at: FOOD },
    places: { to: { kinds: ['block'], from: 'giver', min: 300, max: 1000, snap: 'curb' } },
    items: ['пицата', 'баницата', 'мусаката', 'кутията с кюфтета', 'лазанята'],
    title: ['Гореща доставка', 'Докато е топла'],
    tagline: ['Разносвачът е болен, а поръчките не чакат.'],
    yes: 'Давай я',
    no: 'Друг път',
    thanks: ['Супер! Ето я. Карай, но не я разклащай.'],
    bye: ['Ясно. Ще я занеса сам, като затворя.'],
    failText: ['{item} изстина. {name} връща парите на клиента.'],
    reward: { base: 100, perKm: 200 },
    variants: [
      {
        weight: 1,
        ask: [
          'Разносвачът ми се разболя, а {item} трябва да стигне до {to}, докато е топла. Ще я занесеш ли? {reward} са твои.',
          'Имам поръчка за {to}, а няма кой да я носи. Ако {item} стигне топла — {reward}. Става ли?',
        ],
        steps: [{ type: 'GO_TO_LOCATION', at: '$to', radius: 7, text: 'Занеси {item} до {place}, докато е топла — {time}' }],
        completeText: ['Клиентът се обади — {item} пристигна топла. Браво!', 'Петица от клиента! Ела пак, имам още поръчки.'],
        limit: { base: 60, perKm: 100 },
      },
    ],
  },
  {
    id: 'parcel_pickup',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'lili' }], at: ['block'] },
    places: { from: { kinds: ['parcel_locker'], from: 'giver', min: 200, max: 900, snap: 'curb' } },
    title: ['Пратката на Лили'],
    tagline: ['Три деца, един асансьор, нула свободни ръце.'],
    yes: 'Ще ти я донеса',
    no: 'Нямам време',
    thanks: ['Спасяваш ме! Кодът ти го пратих на телефона.'],
    bye: ['Няма нищо, ще взема децата и ще отидем заедно…'],
    failText: ['Пратката се върна при подателя.'],
    reward: { base: 80, perKm: 220 },
    variants: [
      {
        weight: 1,
        ask: ['Пратката ми чака в {from}, а съм сама с трите деца. Ще ми я донесеш ли? Ще ти дам {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$from', radius: 6, text: 'Вземи пратката на {name} от {place}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Донеси пратката на {name} при {place}' },
        ],
        completeText: ['Точно това чаках! Децата ще са щастливи — вътре е новият им конструктор.'],
      },
    ],
  },
  {
    id: 'lost_thing',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: {
      who: [{ npc: 'civilian', character: 'teodora' }, { npc: 'pensioner', character: 'dyado_kolyo' }, { npc: 'civilian', character: 'lili' }],
      at: ['block'],
    },
    places: {
      thing: { around: 'giver', min: 25, max: 65, snap: 'curb' },
      area: { around: 'thing', min: 4, max: 14, snap: 'none' },
    },
    items: ['ключа от входа', 'телефона', 'портмонето', 'шала', 'плюшеното мече на детето'],
    title: ['Изгубено', 'Детектив от блока'],
    tagline: ['Някъде из двора. Сигурно.'],
    yes: 'Ще потърся',
    no: 'Съжалявам',
    thanks: ['Благодаря! Беше някъде там — между колите и пейките.'],
    bye: ['Добре… Ще търся сам до вечерта.'],
    failText: ['{name} се отказа да търси.'],
    reward: { base: 120, perKm: 0 },
    variants: [
      {
        weight: 1,
        ask: [
          'Изгубих {item} някъде тук, из двора. Ще ми помогнеш ли да потърся? Ще черпя {reward}.',
          'Олеле, къде ми е {item}?! Някъде из двора трябва да е. Помогни ми да го намеря — {reward} са твои.',
        ],
        steps: [
          {
            type: 'FIND_ITEM', at: '$area', radius: 22, tag: '@thing',
            text: 'Намери {item} на {name} — някъде в кръга',
            onStart: [{ do: 'spawnPickup', tag: '@thing', pickup: 'lost_item', at: '$thing' }],
          },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 4, text: 'Върни {item} на {name}' },
        ],
        completeText: ['Ето го! Ти си истински детектив.', 'Благодаря ти! Без теб щях да търся до вечерта.'],
      },
    ],
  },
  {
    id: 'three_points',
    weight: 2,
    giver: { who: [{ npc: 'tracksuit', character: 'vanko' }], at: ['fuel', 'charging_station', 'car_wash'] },
    places: {
      a: { kinds: CHECKPOINTS, from: 'giver', min: 250, max: 600, snap: 'road' },
      b: { kinds: CHECKPOINTS, from: 'a', min: 250, max: 600, snap: 'road' },
      c: { kinds: CHECKPOINTS, from: 'b', min: 250, max: 600, snap: 'road' },
    },
    title: ['Обиколката на Ванко', 'Три точки'],
    tagline: ['Без катастрофи, без полиция. Само ти и часовникът.'],
    yes: 'Дадено!',
    no: 'Друг път',
    thanks: ['Тръгвай! Часовникът вече тече.'],
    bye: ['Страх, а? Добре, добре.'],
    failText: ['{name} се смее: „Друг път, шампионе!“'],
    reward: { base: 150, perKm: 120 },
    variants: [
      {
        weight: 1,
        ask: [
          'Хайде на бас! Обзалагам се, че не можеш да минеш през {a}, {b} и {c} за {limit}. Успееш ли — {reward} са твои.',
          'Казват, че си най-бързият в Полигона. Първо {a}, после {b}, после {c} — за {limit}. Ако ги вземеш — {reward}.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$a', radius: 14, text: 'Точка 1 от 3: {place} — {time}' },
          { type: 'GO_TO_LOCATION', at: '$b', radius: 14, text: 'Точка 2 от 3: {place} — {time}' },
          { type: 'GO_TO_LOCATION', at: '$c', radius: 14, text: 'Точка 3 от 3: {place} — {time}' },
        ],
        completeText: ['Е, браво бе! Не очаквах. Дръж, честно спечелени.'],
        limit: { base: 25, perKm: 75 },
      },
    ],
  },
];
