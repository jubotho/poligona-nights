import type { QuestStepDef, StepOf } from './quests';
import type { PhaseId } from './timeOfDay';
import type { AnchorSpec } from '../world/WorldMap';
import { WRITTEN } from './written';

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
 * time allowed; `{place}` and `{time}` are left for the quest's objective line. What the
 * places store knows of a place: `{to.closes}` (when it shuts tonight) and `{to.address}`;
 * the neighbourhood it is in: `{to.district}` (`Младост 1`); a line that names one is
 * said only when it is known, so give lines without it too. For riddles (a `hidden` step):
 * `{to.kind}` what it is (`детска площадка`), `{to.initial}` the first letter of its name,
 * `{to.dir}` and `{to.dist}` which way and how far (metres) from the place it is measured from.
 */
type Slot = `$${string}`;
/** A quest step written with slots in place of anchors. */
export type Templated<T> = T extends AnchorSpec
  ? AnchorSpec | Slot
  : T extends object
    ? { [K in keyof T]: Templated<T[K]> }
    : T;
/**
 * A job's step with its slots filled in; `leg` gives it time of its own (its `within`):
 * `base` seconds plus `perKm` for each kilometre from the place of the step before.
 * A TALK_TO_NPC step may have, in place of its `dialog`, `say`: what the person asked says (one
 * is picked), as `speaker` (a character). The job makes it a conversation of one line, which the
 * step waits for.
 */
export type FilledStep = { leg?: { base: number; perKm: number } } & (
  | (QuestStepDef & { say?: never; speaker?: never })
  | (Omit<StepOf<'TALK_TO_NPC'>, 'dialog'> & { dialog?: never; say: [string, ...string[]]; speaker: string })
);
/** A job's step as its template has it, written with slots. */
export type JobStep = Templated<FilledStep>;

/** One of the mapped places of these kinds, between `min` and `max` metres from another place of the job. */
export interface JobPlace {
  /** Kinds of mapped places it may be (as OSM tags them: bus_stop, pharmacy, block…). */
  kinds: string[];
  /** The place it is measured from ('giver': where the person stands). */
  from: string;
  min: number;
  max: number;
  snap?: AnchorSpec['snap'];
  /**
   * Open when the job is met, by its real hours (the places store): a place known to be
   * open first, then one whose hours nobody knows, never one known to be shut then.
   */
  open?: boolean;
  /**
   * Only a place whose name has one of these in it (any case: a chain, `Lidl`, `Терминал 2`),
   * or, with `cuisine`, one that cooks one of those (OSM's `pizza`, `sushi`…, from the
   * places store). Give names too: a game without the store knows only the map's names.
   */
  names?: string[];
  cuisine?: string[];
  /** In another neighbourhood than the place it is measured from (`{to.district}`). */
  otherDistrict?: boolean;
}

/** No place of a job is further than this from the one it is measured from (metres): the owner's 3 km. */
export const JOB_REACH = 3000;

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
  /** Hours it is met in, `[from, to)` on the game clock (`[20, 7]` runs past midnight). */
  hours?: [number, number];
  /** Its odds outside `hours`, times `weight` (0 when left out: never). */
  offHours?: number;
  /** What the player carries breaks after this many knocks (`QuestDef.fragile`). */
  fragile?: { knocks: number; speed: number };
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
};

/**
 * The mark over someone who has a job for you (3D and minimap), and the colour of the
 * side line: the blue arrow to the nearest job, its beacon and its marker on the maps.
 */
export const JOB_MARK = { color: '#ffd23a', side: '#3d8bff' };

const SHOPS_AND_STOPS = ['bus_stop', 'pharmacy', 'supermarket', 'convenience', 'bakery', 'clinic', 'post_office'];
const FOOD = ['restaurant', 'fast_food', 'bakery', 'pastry', 'cafe'];
// bus stops are named after blocks and boulevards; charging stations mostly in English, so not these
const CHECKPOINTS = ['bus_stop', 'fuel', 'square'];
/** Places a riddle may hide (a kind every child of the block knows) and places worth a picture. */
const RIDDLES = ['school', 'kindergarten', 'library', 'community_centre', 'sports_centre', 'fitness_centre', 'playground', 'artwork', 'pharmacy', 'bakery', 'pet', 'cafe'];
const PICTURES = ['school', 'library', 'community_centre', 'artwork', 'museum', 'fountain', 'hotel', 'sports_centre', 'place_of_worship', 'attraction', 'cinema', 'theatre', 'stadium', 'bank', 'post_office'];

const BY_HAND: JobTemplate[] = [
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
  {
    // the nephew forgot his card at home, and the inspectors are already on the line
    id: 'ticket_warning',
    weight: 2,
    hours: [7, 21],
    giver: { who: [{ npc: 'pensioner', character: 'chicho_gosho' }], at: ['bus_stop'] },
    places: { to: { kinds: ['bus_stop'], from: 'giver', min: 350, max: 850, snap: 'curb' } },
    title: ['Спирката на контролата', 'Картата на Мишко'],
    tagline: ['Контрольорите слязоха. Трамваят идва.'],
    yes: 'Давай картата',
    no: 'Не мога сега',
    thanks: ['Ето я. Тичай! Чака на {to}.'],
    bye: ['Ех, ще му звънна да слезе и да ходи пеша…'],
    failText: ['Мишко се качи без карта и го глобиха. {name} въздиша.'],
    reward: { base: 110, perKm: 210 },
    variants: [
      {
        weight: 1,
        ask: [
          'Племенникът ми си забрави картата за градския у дома, а контролата току-що слезе тук! Той чака на {to}. Ако му я занесеш преди трамвая — {reward}.',
          'Видях контрольорите да вървят по линията, а Мишко е на {to} без карта. Занеси му я, преди да се качи. Ще ти дам {reward}.',
        ],
        steps: [{ type: 'GO_TO_LOCATION', at: '$to', radius: 10, leg: { base: 45, perKm: 80 }, text: 'Занеси картата на Мишко на {place} преди трамвая — {time}' }],
        completeText: ['Мишко ми писа: качи се с картата и контролата само му кимна. Благодаря!'],
      },
    ],
  },
  {
    id: 'jar_delivery',
    weight: 2,
    hours: [7, 20],
    fragile: { knocks: 1, speed: 4.5 },
    giver: { who: [{ npc: 'pensioner', character: 'lelya_maria' }], at: ['bus_stop', 'block'] },
    places: { to: { kinds: ['block'], from: 'giver', min: 400, max: 1100, snap: 'curb' } },
    items: ['лютеницата', 'компотите', 'туршията', 'буркана с мед', 'сладкото от смокини'],
    title: ['Забравеният буркан', 'Касетката от село'],
    tagline: ['Стъкло. Много стъкло. Карай като с яйца.'],
    yes: 'Внимателно ще я карам',
    no: 'Друг път',
    thanks: ['Дръж я изправена! И по-кротко на легналите полицаи.'],
    bye: ['Хм. Ще я нося сама, полека-лека.'],
    failText: ['Касетката се разби. Цялата кола мирише на {item}.'],
    reward: { base: 160, perKm: 190 },
    variants: [
      {
        weight: 1,
        ask: [
          'Синът ми живее в {to}, а аз забравих да му дам касетката с {item}. Ще му я закараш ли? Само внимателно — стъкло е! {reward} са твои.',
          'Нося от село {item} за сина ми в {to}, ама краката не ме държат. Ще я занесеш ли, без да счупиш нищо? Ще ти дам {reward}.',
        ],
        steps: [{ type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Закарай касетката с {item} до {place} — без удари!' }],
        completeText: ['Синът ми се обади — всичко е цяло! Ето, и един буркан за теб.'],
      },
    ],
  },
  {
    id: 'night_pharmacy',
    weight: 2,
    hours: [20, 7],
    offHours: 0.3,
    giver: { who: [{ npc: 'civilian', character: 'bobi' }], at: ['block'] },
    places: { to: { kinds: ['pharmacy'], from: 'giver', min: 400, max: 1200, snap: 'curb', open: true } },
    title: ['Аварийна аптека', 'Сироп за Ния'],
    tagline: ['Тридесет и осем и пет. И нито една свещичка вкъщи.'],
    yes: 'Тръгвам веднага',
    no: 'Съжалявам',
    thanks: ['Благодаря! Сироп за температура, детски. Аз стоя при нея.'],
    bye: ['Добре… Ще събудя съседката.'],
    failText: ['Съседката донесе сироп преди теб. Ния вече спи.'],
    reward: { base: 140, perKm: 240 },
    variants: [
      {
        weight: 1,
        ask: [
          'Малката вдигна температура, а нямаме сироп! Най-близо е {to}. Ще отскочиш ли до там и обратно? Ще ти дам {reward}.',
          'Моля те, помогни ми! Ния гори, а не мога да я оставя сама. Донеси ми детски сироп от {to} — {reward}.',
          'Ния гори, а сироп няма! {to} работи до {to.closes} — ще стигнеш ли? Ще ти дам {reward}.',
          'Само {to} е отворена наблизо, до {to.closes}. Детски сироп за температура, моля те! {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 7, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 9, seconds: 4, text: 'Купуваш сироп… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси сиропа на {name} — {time}' },
        ],
        completeText: ['Температурата падна. Ния спи като ангелче. Нямам думи.'],
        limit: { base: 75, perKm: 110 },
      },
    ],
  },
  {
    id: 'lost_car',
    weight: 2,
    hours: [6, 16],
    giver: { who: [{ npc: 'civilian', character: 'sasho' }], at: ['block', 'cafe'] },
    places: {
      car: { around: 'giver', min: 80, max: 180, snap: 'curb' },
      area: { around: 'car', min: 8, max: 22, snap: 'none' },
    },
    title: ['Къде паркирах снощи?', 'Колата на Сашо'],
    tagline: ['Снощи място пред блока нямаше. А някъде наоколо — имаше.'],
    yes: 'Дай ключа',
    no: 'Търси си я сам',
    thanks: ['Ето ключа. Някъде в съседните преки е. Мисля.'],
    bye: ['Ох. Ще обикалям с ключа и ще натискам копчето…'],
    failText: ['{name} я намери сам — след два часа обикаляне.'],
    reward: { base: 150, perKm: 0 },
    variants: [
      {
        weight: 1,
        ask: ['Снощи се прибрах късно и паркирах сивата Октавия някъде из съседните преки. Ама къде?! Ще я намериш ли и ще я докараш ли пред блока? {reward}.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери сивата Октавия на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'octavia', at: '$car', color: '#8a8d91', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Ето я! Кълна се, повече не паркирам в тъмното.'],
      },
      {
        weight: 1,
        ask: ['Къде ми е синият Голф?! Снощи го оставих някъде наблизо, ама не помня къде. Намери го и го докарай пред блока — {reward} са твои.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери синия Голф на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'golf', at: '$car', color: '#1f4fa8', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Голфчето ми! Значи е било зад ъгъла. Благодаря!'],
      },
      {
        weight: 1,
        ask: ['Червеното ми Яриса изчезна! Не, не са го откраднали — просто не помня къде съм паркирал. Ще го намериш ли? {reward}.'],
        steps: [
          {
            type: 'STEAL_VEHICLE', at: '$area', radius: 35, search: true, tag: '@car', text: 'Намери червеното Яриса на {name} — някъде в кръга',
            onStart: [{ do: 'spawnVehicle', tag: '@car', vehicle: 'yaris', at: '$car', color: '#b3202a', keys: true }],
          },
          { type: 'DELIVER_VEHICLE', at: '$giver', radius: 10, tag: '@car', text: 'Докарай колата на {name} до {place}' },
        ],
        completeText: ['Ха! Точно където го търсих първия път. Благодаря ти!'],
      },
    ],
  },
  {
    id: 'market_run',
    weight: 2,
    hours: [7, 19],
    giver: { who: [{ npc: 'pensioner', character: 'baba_stefka' }], at: ['block'] },
    places: { to: { kinds: ['supermarket', 'convenience', 'greengrocer', 'marketplace'], from: 'giver', min: 300, max: 900, snap: 'curb', open: true } },
    title: ['Пазарът затваря', 'Количката на баба Стефка'],
    tagline: ['Доматите свършват. Сергиите се прибират.'],
    yes: 'Качвайте се',
    no: 'Не мога',
    thanks: ['Ще ти сложа и една ябълка отгоре. Тръгваме!'],
    bye: ['Добре, утре пак…'],
    failText: ['Затвориха. {name} се прибира с празна количка.'],
    reward: { base: 130, perKm: 180 },
    variants: [
      {
        weight: 1,
        ask: [
          'Ще ме закараш ли до {to}, преди да затворят? После ме върни с покупките. Ще ти дам {reward}.',
          'Количката ми е празна, а в {to} скоро затварят. Закарай ме и после ме върни — {reward} са твои.',
          '{to} затваря в {to.closes}, а у дома няма нищо за вечеря! Закарай ме и после ме върни — {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver', leg: { base: 50, perKm: 110 },
            text: 'Закарай {name} до {place}, преди да затворят — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
          },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 8, text: '{name} пазарува… {time}' },
          {
            type: 'DELIVER_VEHICLE', at: '$giver', radius: 8, withNpc: '@giver',
            text: 'Върни {name} с покупките до {place}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Взех си и доматите, и сиренето. Ти си моето момче!'],
      },
    ],
  },
  {
    id: 'party_supplies',
    weight: 2,
    hours: [19, 4],
    giver: { who: [{ npc: 'civilian', character: 'niki' }], at: ['block'] },
    places: { to: { kinds: ['convenience', 'kiosk', 'supermarket'], from: 'giver', min: 250, max: 700, snap: 'curb', open: true } },
    items: ['леда', 'въглищата за скарата', 'безалкохолните', 'чипса', 'пластмасовите чаши'],
    title: ['Спаси купона', 'Рожденият ден на Алекс'],
    tagline: ['Музиката е готова. Всичко друго — свърши.'],
    yes: 'Идвам с {item}',
    no: 'Не съм за купони',
    thanks: ['Легенда! Ако се забавиш, тортата я режем без теб.'],
    bye: ['Е, ще пием вода от чешмата…'],
    failText: ['Купонът заглъхна. {name} пише: „Следващия път!“'],
    reward: { base: 110, perKm: 210 },
    variants: [
      {
        weight: 1,
        ask: [
          'Свърши ни {item}, а купонът тепърва почва! Ще отскочиш ли до {to} и обратно? Скинахме се — {reward}.',
          'Рожденият ден на Алекс е, а забравихме {item}! Донеси от {to}, моля те. {reward} са твои.',
          'Свърши ни {item}! {to} е отворен до {to.closes} — ще отскочиш ли и обратно? {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 7, text: 'Купи {item} от {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 9, seconds: 3, text: 'Плащаш… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси {item} на {name} — {time}' },
        ],
        completeText: ['Купонът е спасен! Алекс те кани на тортата.'],
        limit: { base: 60, perKm: 90 },
      },
    ],
  },
  {
    id: 'jump_start',
    weight: 2,
    giver: { who: [{ npc: 'tracksuit', character: 'bai_stoyan' }], at: ['fuel', 'car_repair', 'car_wash', 'tyres'] },
    places: { car: { around: 'giver', min: 300, max: 900, snap: 'curb' } },
    title: ['Пътна помощ с кабели', 'Акумулаторът на съседа'],
    tagline: ['Червеният към плюса. Черният — към маса. Винаги.'],
    yes: 'Скачай, бай Стояне',
    no: 'Бързам',
    thanks: ['Кабелите са у мен. Карай!'],
    bye: ['Ще го бутаме тогава…'],
    failText: ['Съседът извика пътна помощ. {name} клати глава.'],
    reward: { base: 130, perKm: 170 },
    variants: [
      {
        weight: 1,
        ask: [
          'На съседа му падна акумулаторът — колата му стои при {car}. Закарай ме с кабелите до там. Ще ти дам {reward}.',
          'Сутрешният студ уби акумулатора на съседа. Колата му е при {car}. Ще ме метнеш ли с кабелите? {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$car', radius: 10, withNpc: '@giver',
            text: 'Закарай {name} с кабелите до колата на съседа — {place}',
            onStart: [{ do: 'follow', tag: '@giver' }, { do: 'spawnVehicle', tag: '@dead', vehicle: 'passat', at: '$car', color: '#4a5a3a' }],
          },
          {
            type: 'WAIT_AT', at: '$car', radius: 12, seconds: 6, text: '{name} подава ток… {time}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Запали от първия път! Съседът черпи, аз ти давам това.'],
      },
    ],
  },
  {
    id: 'banitsa_hunt',
    weight: 2,
    hours: [7, 11],
    giver: { who: [{ npc: 'civilian', character: 'kristina' }], at: ['block', 'bus_stop'] },
    places: {
      bake: { kinds: ['bakery', 'pastry', 'fast_food'], from: 'giver', min: 300, max: 850, snap: 'curb', open: true },
      to: { kinds: ['bus_stop', 'company', 'it', 'research'], from: 'bake', min: 250, max: 600, snap: 'curb' },
    },
    title: ['Истинската баница', 'Закуска на път за офиса'],
    tagline: ['Топлата тава излиза в осем. В осем и десет я няма.'],
    yes: 'Скачай',
    no: 'Не днес',
    thanks: ['Бързо! Ако свърши топлата, денят ми е провален.'],
    bye: ['Ох. Пак кроасан от автомата…'],
    failText: ['Топлата баница свърши. Кристина яде кроасан от автомата.'],
    reward: { base: 140, perKm: 200 },
    variants: [
      {
        weight: 1,
        ask: [
          'Закарай ме до {bake}, преди да свърши топлата баница, и после до {to} — закъснявам за работа! {reward} са твои.',
          'Без баница от {bake} не мога да почна деня. Ще ме закараш ли там, а после до {to}? Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$bake', radius: 9, withNpc: '@giver', leg: { base: 45, perKm: 100 },
            text: 'Закарай {name} до {place}, преди да свърши топлата — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
          },
          { type: 'WAIT_AT', at: '$bake', radius: 12, seconds: 5, text: '{name} си купува баница… {time}' },
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver',
            text: 'Остави {name} до {place}',
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Топла и хрупкава! Спаси ми сутринта.'],
      },
    ],
  },
  {
    id: 'street_check',
    weight: 2,
    hours: [21, 5],
    giver: { who: [{ npc: 'civilian', character: 'zhoro' }], at: ['square', 'cafe', 'community_centre', 'bus_stop'] },
    places: {
      a: { kinds: ['recycling', 'bus_stop'], from: 'giver', min: 200, max: 500, snap: 'curb' },
      b: { kinds: ['recycling', 'bus_stop'], from: 'a', min: 200, max: 500, snap: 'curb' },
      c: { kinds: ['recycling', 'bus_stop'], from: 'b', min: 200, max: 500, snap: 'curb' },
    },
    title: ['Нощен патрул', 'Кварталният репортер'],
    tagline: ['Светят ли лампите? Извозен ли е боклукът? Някой трябва да провери.'],
    yes: 'Проверявам',
    no: 'Не тази вечер',
    thanks: ['Супер! Снимай с очите. После ми разказваш.'],
    bye: ['Ще ида сам утре сутрин…'],
    failText: ['Жоро писа доклада без теб.'],
    reward: { base: 170, perKm: 150 },
    variants: [
      {
        weight: 1,
        ask: [
          'Пиша доклад до района: къде не светят лампите и къде не са извозили боклука. Ще огледаш ли {a}, {b} и {c} и ще ми кажеш ли? {reward}.',
          'Кварталът заслужава да е светъл! Огледай {a}, после {b} и {c}, и ела да ми разкажеш. Ще ти дам {reward}.',
        ],
        steps: [
          { type: 'LOOK_AT', at: '$a', radius: 25, seconds: 2, text: 'Огледай {place} (1 от 3)' },
          { type: 'LOOK_AT', at: '$b', radius: 25, seconds: 2, text: 'Огледай {place} (2 от 3)' },
          { type: 'LOOK_AT', at: '$c', radius: 25, seconds: 2, text: 'Огледай {place} (3 от 3)' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 6, text: 'Разкажи на {name} какво видя — {place}' },
        ],
        completeText: ['Чудесен доклад! Утре го пращам в района. Кварталът ти благодари.'],
      },
    ],
  },
  {
    id: 'airport_run',
    weight: 1,
    giver: { who: [{ npc: 'civilian', character: 'teodora' }, { npc: 'civilian', character: 'sasho' }], at: ['block', 'bus_stop', 'hotel'] },
    places: {
      to: { kinds: ['bus_stop', 'building', 'station', 'taxi'], names: ['Летище София', 'Терминал 1', 'Терминал 2'], from: 'giver', min: 800, max: 3000, snap: 'curb' },
    },
    title: ['Полетът не чака', 'До летището, бързо!'],
    tagline: ['Гишето затваря четиридесет минути преди полета. Куфарът вече е в багажника.'],
    yes: 'Слагай колана',
    no: 'Вземи такси',
    thanks: ['Супер! Куфарът е малък, обещавам.'],
    bye: ['Ох… Ще звъня за такси и ще се моля.'],
    failText: ['Гишето затвори. Самолетът излетя без {name}.'],
    reward: { base: 220, perKm: 170 },
    variants: [
      {
        weight: 1,
        ask: [
          'Изпускам самолета! Закарай ме до {to} — {reward} са твои, само бързо!',
          'Полетът ми е след час, а таксито не дойде. Ще ме закараш ли до {to}? Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 10, withNpc: '@giver',
            text: 'Закарай {name} до {place} — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Стигнахме! Ще ти донеса магнитче от Лисабон.', 'Успяхме! Пиши ми — ще ти пратя снимка от самолета.'],
        limit: { base: 60, perKm: 95 },
      },
    ],
  },
  {
    id: 'cross_town',
    weight: 2,
    hours: [8, 21],
    giver: { who: [{ npc: 'civilian', character: 'baba_pena' }, { npc: 'civilian', character: 'dyado_kolyo' }], at: ['block', 'bus_stop'] },
    places: { to: { kinds: ['block'], from: 'giver', min: 1200, max: 3000, snap: 'curb', otherDistrict: true } },
    title: ['На гости в другия квартал', 'Буркан сладко за сестра ми'],
    tagline: ['Автобусът идва веднъж на час. А сестрата чака с баница.'],
    yes: 'Качвайте се',
    no: 'Не мога сега',
    thanks: ['Благодаря ти, моето момче! Ще ти кажа пътя.'],
    bye: ['Е, ще чакам автобуса тогава…'],
    failText: ['Автобусът дойде преди теб. {name} отиде с него.'],
    reward: { base: 150, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Сестра ми живее в {to.district}, на {to}. Ще ме закараш ли? Ще ти дам {reward}.',
          'Отивам на гости чак в {to.district} — {to}. Автобусът го няма. Ще ме закараш ли за {reward}?',
          'Ще ме закараш ли до {to}? Сестра ми ме чака с баница. Ще ти дам {reward}.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 9, withNpc: '@giver',
            text: 'Закарай {name} до {place} — {time}',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Пристигнахме! Ето, вземи и буркан сладко.', 'Благодаря ти! Като се върна, ще ти разкажа всичко.'],
        limit: { base: 70, perKm: 100 },
      },
    ],
  },
  {
    id: 'chain_errand',
    weight: 2,
    hours: [8, 21],
    offHours: 0.2,
    giver: { who: [{ npc: 'civilian', character: 'baba_stefka' }, { npc: 'civilian', character: 'lili' }], at: ['block', 'bus_stop'] },
    places: {
      to: { kinds: ['supermarket'], names: ['Lidl', 'Лидл', 'Kaufland', 'Кауфланд', 'Billa', 'Била', 'Фантастико', 'T Market', 'Т Маркет'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
    },
    title: ['Само от там!', 'Онова кисело мляко'],
    tagline: ['Има магазин до блока. Но онова кисело мляко го има само в един.'],
    yes: 'Ще го взема',
    no: 'Не сега',
    thanks: ['Ох, благодаря! Синята кофичка, не бялата.'],
    bye: ['Е, ще мина и без него…'],
    failText: ['Свършило е. {name} ще мине и без него днес.'],
    reward: { base: 110, perKm: 190 },
    variants: [
      {
        weight: 3,
        ask: [
          'Онова кисело мляко го има само в {to}. Ще ми донесеш ли една кофичка? Ще ти дам {reward}.',
          'Внуците ядат само от {to}! Ще отскочиш ли до там и обратно? {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Търсиш синята кофичка… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси покупките на {name} — {time}' },
        ],
        completeText: ['Точно тази! Ти си злато.'],
        limit: { base: 70, perKm: 110 },
      },
      {
        weight: 2,
        places: {
          to: { kinds: ['post_office', 'parcel_locker', 'courier'], names: ['Еконт', 'Econt', 'Спиди', 'Speedy', 'easybox', 'Box Now', 'Бокс Нау'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
        },
        ask: [
          'Пратката ми чака в {to}, а аз не мога да оставя децата. Ще ми я вземеш ли? {reward}.',
          'Пристигнала ми е пратка в {to}! Ще ми я донесеш ли? Ще ти дам {reward}.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Взимаш пратката… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси пратката на {name} — {time}' },
        ],
        completeText: ['Новите обувки на малкия! Точно навреме.'],
        limit: { base: 70, perKm: 110 },
      },
    ],
  },
  {
    id: 'food_craving',
    weight: 2,
    hours: [11, 23],
    giver: { who: [{ npc: 'civilian', character: 'vanko' }, { npc: 'civilian', character: 'niki' }, { npc: 'civilian', character: 'teodora' }], at: ['block', 'bus_stop', 'school', 'university'] },
    places: {
      to: { kinds: ['restaurant', 'fast_food'], cuisine: ['pizza'], names: ['пица', 'pizza', 'пицария'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true },
    },
    title: ['Гладни сме!', 'Доставка с чар'],
    tagline: ['Приложенията казват „час и половина“. Стомахът казва „сега“.'],
    yes: 'Тръгвам',
    no: 'Готви си сам',
    thanks: ['Ти си герой! Ще чакам тук и ще броя минутите.'],
    bye: ['Е, пак сандвич…'],
    failText: ['Изстина. {name} си направи сандвич.'],
    reward: { base: 100, perKm: 200 },
    variants: [
      {
        weight: 3,
        ask: [
          'Умирам за пица! Най-добрата е в {to}. Ще ми донесеш ли една? Ще ти дам {reward}.',
          'Пица от {to}, моля те! Голяма, с много кашкавал. {reward} са твои.',
        ],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 6, text: 'Пицата се пече… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси пицата на {name}, докато е топла — {time}' },
        ],
        completeText: ['Още е топла! Едно парче е твое.'],
        limit: { base: 75, perKm: 120 },
      },
      {
        weight: 1,
        places: { to: { kinds: ['restaurant', 'fast_food'], cuisine: ['sushi', 'japanese'], names: ['суши', 'sushi'], from: 'giver', min: 300, max: 2500, snap: 'curb', open: true } },
        ask: ['Искам суши! От {to} са най-хубавите. Ще ми донесеш ли? {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 6, text: 'Навиват ти сушито… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси сушито на {name} — {time}' },
        ],
        completeText: ['С много уасаби! Перфектно.'],
        limit: { base: 75, perKm: 120 },
      },
      {
        weight: 2,
        places: { to: { kinds: ['fast_food', 'restaurant'], cuisine: ['kebab', 'doner'], names: ['дюнер', 'doner', 'döner', 'кебап', 'kebab'], from: 'giver', min: 300, max: 2000, snap: 'curb', open: true } },
        ask: ['Един дюнер от {to} и съм нов човек! Ще ми донесеш ли? Ще ти дам {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Режат месото… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси дюнера на {name} — {time}' },
        ],
        completeText: ['С много сос, точно както го обичам!'],
        limit: { base: 70, perKm: 120 },
      },
      {
        weight: 1,
        places: { to: { kinds: ['fast_food', 'restaurant', 'cafe', 'pastry'], cuisine: ['crepe', 'pancake'], names: ['палачинк', 'crepe', 'crêpe'], from: 'giver', min: 300, max: 2500, snap: 'curb', open: true } },
        ask: ['Палачинка с шоколад от {to}! Сестра ми има рожден ден. Ще донесеш ли? {reward}.'],
        steps: [
          { type: 'GO_TO_LOCATION', at: '$to', radius: 8, text: 'Отиди до {place} — {time}' },
          { type: 'WAIT_AT', at: '$to', radius: 12, seconds: 5, text: 'Палачинката се прави… {time}' },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 5, text: 'Занеси палачинката на {name} — {time}' },
        ],
        completeText: ['С шоколад и банан! Сестра ми ще полудее от радост.'],
        limit: { base: 75, perKm: 120 },
      },
    ],
  },
  // ---- games on the street: a riddle, pictures, a quiet ride, posters, a lost cat, a taxi to follow, a race
  {
    id: 'riddle_hunt',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'pensioner', character: 'dyado_kolyo' }, { npc: 'tracksuit', character: 'vanko' }], at: ['block', 'bus_stop'] },
    places: { to: { kinds: RIDDLES, from: 'giver', min: 250, max: 700, snap: 'open' } },
    title: ['Загадка от квартала', 'Познаваш ли Полигона?'],
    tagline: ['Без карта, без стрелка. Само ти и кварталът.'],
    yes: 'Приемам',
    no: 'Друг път',
    thanks: ['Хайде! И без телефона — честно.', 'Тръгвай. Ще разбера, ако гледаш картата!'],
    bye: ['Ех, младите вече не познават квартала.', 'Страх те е да не се загубиш, а?'],
    failText: ['{name}: „Не го намери, а? Утре пак ще те питам.“'],
    reward: { base: 120, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Я да видим колко добре познаваш квартала. Мисля си за едно място наблизо — {to.kind}. Намери го пеша, без карта, и {reward} са твои.',
          'Знам едно място наблизо — {to.kind}. Сигурен съм, че няма да го намериш пеша и без карта! Ако успееш — {reward}.',
        ],
        steps: [
          {
            type: 'GO_TO_LOCATION', at: '$to', radius: 10, hidden: true, onFoot: true,
            text: 'Намери {to.kind} от загадката на {name} — пеша, без карта',
            clues: ['На около {to.dist} м {to.dir} от мястото, където говорихме', 'Името започва с „{to.initial}“'],
          },
        ],
        completeText: ['Браво бе! Значи наистина си от квартала.', 'Позна! Не очаквах. Ето, заслужи си ги.'],
      },
    ],
  },
  {
    id: 'photo_course',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'teodora' }, { npc: 'civilian', character: 'zhoro' }], at: ['block', 'bus_stop', 'cafe'] },
    places: {
      a: { kinds: PICTURES, from: 'giver', min: 200, max: 800, snap: 'open' },
      b: { kinds: PICTURES, from: 'a', min: 200, max: 700, snap: 'open' },
    },
    title: ['Две снимки', 'Фотограф за един ден'],
    tagline: ['Курсът по фотография иска „истински квартал“. Има го — трябва само да го снимаш.'],
    yes: 'Ще ги снимам',
    no: 'Не съм фотограф',
    thanks: ['Супер! Хващай ги в средата и с малко небе отгоре.'],
    bye: ['Добре, ще ги снимам с телефона после…'],
    failText: ['{name} пусна снимки от интернет. Преподавателят веднага позна.'],
    reward: { base: 140, perKm: 150 },
    variants: [
      {
        weight: 1,
        ask: [
          'За курса по фотография трябват две снимки от квартала: {a} и {b}. Ще ги снимаш ли вместо мен? {reward} са твои.',
          'Помогни ми! Утре предавам снимки на {a} и {b}, а нямам време. {reward}, ако ги снимаш.',
        ],
        steps: [
          { type: 'PHOTO_OF', at: '$a', radius: 50, text: 'Снимай {place} — отвори фото режима и го хвани в средата' },
          { type: 'PHOTO_OF', at: '$b', radius: 50, text: 'И втората: снимай {place}' },
        ],
        completeText: ['Каква светлина! Преподавателят ще си помисли, че съм аз.', 'Перфектни са! Едната ще я сложа на стената.'],
      },
    ],
  },
  {
    id: 'sleeping_baby',
    weight: 2,
    giver: { who: [{ npc: 'civilian', character: 'bobi' }], at: ['pharmacy', 'supermarket', 'convenience', 'bus_stop'] },
    places: { to: { kinds: ['block'], from: 'giver', min: 400, max: 1200, snap: 'curb' } },
    title: ['Шшшт!', 'Бебето спи'],
    tagline: ['Ния заспа. Ако се събуди, всички плачем.'],
    yes: 'Качвайте се',
    no: 'Не мога сега',
    thanks: ['Благодаря! Тихо, тихо… и без дупки, ако може.'],
    bye: ['Добре. Ще я разхождам с количката до вкъщи…'],
    failText: ['Ния се събуди. Боби плаче заедно с нея.'],
    reward: { base: 140, perKm: 200 },
    variants: [
      {
        weight: 1,
        ask: [
          'Малката най-сетне заспа в количката, а аз не съм спал от вчера. Ще ни закараш ли до {to}? Но кротко — до 40, иначе се буди. {reward} за теб.',
        ],
        steps: [
          {
            type: 'DELIVER_VEHICLE', at: '$to', radius: 8, withNpc: '@giver', maxKmh: 40,
            text: 'Закарай {name} и бебето до {place} — до 40 км/ч!',
            onStart: [{ do: 'follow', tag: '@giver' }],
            onDone: [{ do: 'dismiss', tag: '@giver' }],
          },
        ],
        completeText: ['Още спи! Ти си магьосник. Ето, и тихо затвори вратата.'],
      },
    ],
  },
  {
    id: 'concert_posters',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'niki' }], at: ['block', 'bus_stop', 'school'] },
    places: {
      a: { kinds: ['bus_stop'], from: 'giver', min: 120, max: 550, snap: 'curb' },
      b: { kinds: ['bus_stop'], from: 'a', min: 120, max: 500, snap: 'curb' },
      c: { kinds: ['bus_stop'], from: 'b', min: 120, max: 500, snap: 'curb' },
    },
    title: ['Плакатите', 'Концерт в квартала'],
    tagline: ['Групата свири в петък. Никой не знае. Още.'],
    yes: 'Давай плакатите',
    no: 'Нямам време',
    thanks: ['Ето ги! И тиксото. Пеша е по-бързо — няма къде да паркираш до спирките.'],
    bye: ['Добре… ще ги лепя сам между репетициите.'],
    failText: ['Плакатите още са в раницата. Концертът ще е за петима.'],
    reward: { base: 120, perKm: 120 },
    variants: [
      {
        weight: 1,
        ask: [
          'Свирим в петък, а никой не знае! Ще залепиш ли по един плакат на три спирки наблизо — {a}, {b} и {c}? В какъвто ред искаш. {reward}.',
        ],
        steps: [
          { type: 'VISIT_ALL', stops: ['$a', '$b', '$c'], radius: 10, onFoot: true, text: 'Залепи плакат на всяка от трите спирки — пеша, в какъвто ред искаш — {time}' },
        ],
        completeText: ['Видях ги! Вече трима ме питаха за концерта. Ела и ти!'],
        limit: { base: 240, perKm: 600 },
      },
    ],
  },
  {
    id: 'lost_cat',
    weight: 2,
    phases: ['sunrise', 'day', 'sunset'],
    giver: { who: [{ npc: 'civilian', character: 'lili' }], at: ['block'] },
    places: {
      w1: { around: 'giver', min: 30, max: 80, snap: 'open' },
      w2: { around: 'w1', min: 50, max: 110, snap: 'open' },
      cat: { around: 'w2', min: 20, max: 50, snap: 'curb' },
      area: { around: 'cat', min: 4, max: 12, snap: 'none' },
    },
    title: ['Къде е Пухчо?', 'Котешки детектив'],
    tagline: ['Сив, с бяла лапа, отговаря на „кис-кис“. Понякога.'],
    yes: 'Ще го намеря',
    no: 'Съжалявам',
    thanks: ['Благодаря! Питай съседите — те виждат всичко.'],
    bye: ['Добре… Децата ще плачат цяла вечер.'],
    failText: ['Пухчо се прибра сам за вечеря. Без твоя помощ.'],
    reward: { base: 160, perKm: 0 },
    variants: [
      {
        weight: 1,
        ask: ['Котаракът ни избяга! Децата реват. Питай баба Пена на пейката — тя вижда всичко. Ще ти дам {reward}, само ми го намери.'],
        steps: [
          {
            type: 'TALK_TO_NPC', tag: '@w1', text: 'Разпитай баба Пена дали е виждала Пухчо',
            onStart: [{ do: 'spawnNpc', tag: '@w1', npc: 'pensioner', character: 'baba_pena', at: '$w1' }],
            say: ['Сивият котарак ли? Мина оттук преди малко, гонеше гълъб. Питай чичо Гошо — той не мърда от онази пейка.'],
            speaker: 'baba_pena',
          },
          {
            type: 'TALK_TO_NPC', tag: '@w2', text: 'Разпитай чичо Гошо',
            onStart: [{ do: 'spawnNpc', tag: '@w2', npc: 'pensioner', character: 'chicho_gosho', at: '$w2' }],
            say: ['С бялата лапа? Скри се под колите ей там. Внимавай, плашлив е.'],
            speaker: 'chicho_gosho',
          },
          {
            type: 'FIND_ITEM', at: '$area', radius: 20, tag: '@cat', text: 'Намери Пухчо — някъде под колите, в кръга',
            onStart: [{ do: 'spawnPickup', tag: '@cat', pickup: 'lost_item', at: '$cat' }],
          },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 4, text: 'Върни Пухчо на {name}' },
        ],
        completeText: ['Пухчо! Ах, ти, разбойник такъв! Благодаря ти — ето, заслужи си ги.'],
      },
    ],
  },
  {
    id: 'taxi_suitcase',
    weight: 2,
    giver: { who: [{ npc: 'civilian', character: 'kristina' }, { npc: 'civilian', character: 'teodora' }], at: ['bus_stop', 'hotel', 'block'] },
    places: {
      car: { around: 'giver', min: 25, max: 60, snap: 'road' },
      to: { kinds: ['block', 'supermarket', 'fuel', 'bus_stop'], from: 'giver', min: 500, max: 1100, snap: 'road' },
    },
    title: ['Куфарът!', 'Следвай онова такси'],
    tagline: ['Слязох. Куфарът — не.'],
    yes: 'Тръгвам след него',
    no: 'Не мога',
    thanks: ['Бързо! Ей го, жълтото, още товари някого!'],
    bye: ['Ох… ще звъня на диспечерката.'],
    failText: ['Таксито изчезна. Куфарът ще го търсят по телефона.'],
    reward: { base: 150, perKm: 180 },
    variants: [
      {
        weight: 1,
        ask: ['Слязох от таксито, а куфарът ми остана в багажника! Ей го, още е тук. Качи се в кола и го следвай, докато спре — {reward}, ако ми го върнеш!'],
        steps: [
          {
            type: 'FOLLOW', tag: '@taxi', at: '$to', radius: 70, pace: 0.8,
            text: 'Следвай таксито, докато спре — не го изпускай!',
            onStart: [{ do: 'spawnVehicle', tag: '@taxi', vehicle: 'taxi', at: '$car' }],
            onDone: [{ do: 'message', from: '{who}', text: 'Спря ли?! Шофьорът ще ти даде куфара — кажи му, че е мой!' }],
          },
          { type: 'GO_TO_LOCATION', at: '$giver', radius: 6, text: 'Върни куфара на {name} — {place}' },
        ],
        completeText: ['Куфарът ми! Вътре е роклята за довечера. Ти ми спаси вечерта!'],
      },
    ],
  },
  {
    id: 'street_race',
    weight: 2,
    giver: { who: [{ npc: 'tracksuit', character: 'vanko' }], at: ['fuel', 'car_wash', 'bus_stop', 'block'] },
    places: {
      start: { around: 'giver', min: 20, max: 50, snap: 'road' },
      to: { kinds: CHECKPOINTS, from: 'giver', min: 600, max: 1300, snap: 'road' },
    },
    title: ['Надбягване', 'Кой е по-бърз?'],
    tagline: ['Братовчедът на Ванко казва, че никой в квартала не го е бил.'],
    yes: 'Да видим!',
    no: 'Друг път',
    thanks: ['Застани до сивия голф. На три — тръгвате!'],
    bye: ['Страх, а? Разбирам.'],
    failText: ['{name} се хили: „Реванш, когато искаш, шампионе!“'],
    reward: { base: 200, perKm: 160 },
    variants: [
      {
        weight: 1,
        ask: [
          'Братовчед ми е в сивия голф и казва, че е най-бързият в квартала. Бий го до {to} и {reward} са твои!',
          'Мислиш, че си бърз? Братовчед ми те чака в голфа. Който стигне пръв до {to}! Биеш ли го — {reward} са твои.',
        ],
        steps: [
          {
            type: 'RACE', tag: '@rival', at: '$to', radius: 14, pace: 0.85, by: ['car', 'bike'],
            text: 'Надбягване до {place}! Стигни пръв',
            onStart: [{ do: 'spawnVehicle', tag: '@rival', vehicle: 'golf', color: '#8c9196', at: '$start' }],
          },
        ],
        completeText: ['Пръв! Братовчед ми още не може да повярва. Ето ги — честно спечелени.'],
      },
    ],
  },
];

/** Every job: the ones written by hand above, and the ones the writers' room wrote and the owner kept (`written.ts`). */
export const JOB_TEMPLATES: JobTemplate[] = [...BY_HAND, ...WRITTEN.templates];
