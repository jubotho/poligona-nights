import type { AnchorSpec } from '../world/WorldMap';
import type { ArtName } from './art';
import type { Action } from './actions';

/**
 * QUEST REGISTRY — add an entry here to add a mission. Steps are chained by the
 * QuestSystem state machine; locations are anchors resolved against the real map
 * (street names, landmarks) with a relative-position fallback, never raw coordinates.
 */
export type QuestStepType =
  | 'GO_TO_LOCATION' | 'TALK_TO_NPC' | 'STEAL_VEHICLE'
  | 'LOSE_WANTED_LEVEL' | 'DELIVER_VEHICLE' | 'SURVIVE_TIMER' | 'FIND_ITEM'
  /** Stay at `at` (within `radius`, standing still) for `seconds`. */
  | 'WAIT_AT'
  /** Come within `radius` of `at` and look at it for `seconds` (check a lamp, a bin, a shop window). */
  | 'LOOK_AT'
  /** Photograph `at` in photo mode, from within `radius` metres (a shop window, a fountain, a church). */
  | 'PHOTO_OF'
  /** Come within `radius` of each of `stops`, in any order. */
  | 'VISIT_ALL'
  /**
   * Keep up with the car `tag`: it waits until the player comes near, then drives itself to
   * `at`; falling more than `radius` metres behind for `seconds` loses it.
   */
  | 'FOLLOW'
  /**
   * Race the car `tag` to `at`: stand beside it, a count of `seconds` and it drives off; the
   * first there wins (`pace`: how hard it drives, 1 its usual).
   */
  | 'RACE'
  /**
   * Burn out the vehicle `tag` (a wreck, or gone): set it on fire (`ignite`) or let a crash do it,
   * and get out in time. Whoever stays in it ends up in hospital, which fails it.
   */
  | 'WRECK_VEHICLE'
  /** Get out of the vehicle `tag`: on the ground, or out of a plane in the air under a parachute. */
  | 'LEAVE_VEHICLE'
  /**
   * Catch up, on foot, with the person `tag`, who runs from the player as a game (`RUNAWAY` in
   * npcs.ts) until touched; then they stand.
   */
  | 'CATCH'
  /**
   * Follow the person `tag` on their walk to `at` without being noticed: never nearer than a
   * few steps for long, never more than `radius` metres behind for `seconds`. Noticed or lost
   * is the step lost (`orElse`, or the quest fails).
   */
  | 'SHADOW'
  /**
   * Gather every pickup tagged `tag` (several share it: `spawnPickup` with `count`, or one each).
   * The nearest left is marked; with `at` and `search`, only a ring to look in.
   */
  | 'COLLECT'
  /** Talk to every one of `people`, in any order: each has a talk of their own. */
  | 'ASK_ALL'
  /** Talk to one of `people`, whichever the player picks: that ends it, and what that one stands for is noted. */
  | 'CHOOSE_ONE'
  /**
   * Everyone tagged `tag` gets into the vehicle the player drives (a bus and the people at its
   * stop): it stops within `radius` metres of them, and they come by themselves.
   */
  | 'PICK_UP'
  /** Stop the truck `inVehicle` (one with a crane) beside the car `tag`: the crane lifts it onto the bed. `DELIVER_VEHICLE` sets it down. */
  | 'LIFT_VEHICLE'
  /** Hold the water of `inVehicle` (one with a cannon) on `at`, or on the vehicle `tag`, for `seconds` in all. */
  | 'SPRAY';

/** Someone a step sends the player to talk to. */
export interface StepPerson {
  tag: string;
  dialog: string;
  /** Noted in the quest when the talk with them ends (CHOOSE_ONE: who was picked). */
  note?: string;
}

/** Vehicles a step may ask the player to arrive in (`by`): what kind of thing they drive. */
export type VehicleClass = 'car' | 'van' | 'truck' | 'bike' | 'plane';

/** How the quest machine plays the steps that need numbers of their own. */
export const QUEST_TUNING = {
  /** A hidden target: a new clue every so many seconds, and once they are all told, its marker after as long again. */
  hidden: { clueEvery: 30, heat: [40, 120, 300] as const },
  /** PHOTO_OF: how far off the middle of the picture the place may stand (radians). */
  /** How far off the middle of a picture a place may be (radians), from how far it counts, the ring on it (metres). */
  photo: { aside: 0.5, reach: 60, mark: 8 },
  /** `maxKmh`: seconds over the limit that make a strike, and the strikes it takes (the next fails). */
  speeding: { strike: 1.5, strikes: 2 },
  /** FOLLOW: how near the car the player must come before it drives off (m), and the seconds lost from sight it forgives. */
  follow: { start: 40, lose: 10, radius: 70 },
  /** RACE: how near the rival the start is (m), the count, and how near its goal it has arrived (m). */
  race: { start: 18, count: 3, arrived: 10 },
  /** CATCH: how near counts as caught (m), and from how near a player in a car is told to get out. */
  catch: { reach: 1.8, hint: 25 },
  /**
   * SHADOW: how near the player comes before they set off (m), how near is too near and for how
   * long before they notice (s), how far behind is lost (m) after how long (s), how near
   * their goal they have arrived (m), and how briskly they walk when the step gives no `pace`.
   */
  shadow: { start: 25, near: 7, seen: 2.5, radius: 40, lose: 8, arrived: 3, pace: 1.3 },
  /** PICK_UP: how near the vehicle stops (m), slower than what it counts as standing (m/s), and how many times as far off those still coming stay behind. */
  pickUp: { radius: 14, stopped: 1.5, leave: 2.5 },
  /** LIFT_VEHICLE: how near the car the truck must stand (m), from how near the player is told so, and how still (m/s). */
  lift: { reach: 6, hint: 18, stopped: 0.5 },
  /** SPRAY: how wide the place is that must be wet (m, its radius), and from how near the player is told how. */
  spray: { wide: 1.5, hint: 45 },
};

/** How many quests' endings a player's save remembers (`QuestDef.remembered`). */
export const QUEST_MEMORY = { most: 30 };

/**
 * Kinds of step that can be lost while they are played: the car followed gets away, the race
 * is lost, the one shadowed notices. With `orElse` that is done in place of failing and the step
 * is over.
 */
export const LOSABLE: QuestStepType[] = ['FOLLOW', 'RACE', 'SHADOW'];

/**
 * The beacon over the place the player is sent to, in the 3D view: how tall its column of
 * light is and how wide at most (m). From a plane or under a parachute (`air`) a column
 * that size is a speck, so it stands much taller and wider.
 */
export const BEACON = { tall: 34, wide: 2.6, air: { tall: 500, wide: 12 } };

/** What every step may have, whatever its kind: its line, its conditions and its actions. */
interface StepBase {
  /** Objective line. `{place}` → resolved street / landmark, `{time}` → timer. */
  text: string;
  /** Seconds for this step alone (`{time}` shows them): it fails when they run out. */
  within?: number;
  /** Tagged vehicles that must not be wrecked during this step, or the mission fails. */
  protect?: string[];
  /** It counts only on foot. */
  onFoot?: boolean;
  /** It counts only driving one of these. */
  by?: VehicleClass[];
  /**
   * It counts only at the wheel of this tagged vehicle: while the player is not in it, the marker
   * leads to it. Losing it (burnt out, gone) fails the quest.
   */
  inVehicle?: string;
  /** It counts only with the siren of what they drive on. */
  siren?: boolean;
  /** No faster than this while the step lasts (km/h): a strike for each stretch over it, too many fail it. */
  maxKmh?: number;
  /** It counts only this many metres above the ground or higher (flying), or this low or lower. */
  above?: number;
  below?: number;
  /**
   * How a quest branches: the step is played only when this was noted in the quest being played
   * (`{ do: 'note' }`: an answer given in a talk, a rule broken), or only when it was not.
   */
  if?: string;
  unless?: string;
  onStart?: StepAction[];
  onDone?: StepAction[];
  /**
   * What breaking this step's own rule does in place of failing the quest: its time (`within`)
   * runs out, or its speed limit is broken once too often. The step then goes on with no clock
   * and no limit. On a step that can be lost (`LOSABLE`), what losing it does: the step is then
   * over. A `note` here leads to other steps or another ending.
   */
  orElse?: StepAction[];
}

/** An action of a step: it may be run only when something was noted in the quest, or was not. */
export type StepAction = Action & { if?: string; unless?: string };

/** Fields only some kinds of step read. Which kind takes which: `StepTakes`. */
interface KindFields {
  at: AnchorSpec;
  /** Arrival radius in metres; FIND_ITEM: how far round `at` the thing may lie (wider when it had to be moved into the open). */
  radius: number;
  /**
   * The ring round `at` shows where to look, not where the thing is (STEAL_VEHICLE: a car
   * parked somewhere in the ring, found by walking round). FIND_ITEM always does, without it.
   */
  search: boolean;
  /** Vehicle / NPC / pickup this step is about (FIND_ITEM: the pickup to find). */
  tag: string;
  /** STEAL_VEHICLE: any vehicle of this type counts (it is then tagged with `tag`). */
  vehicleType: string;
  /** TALK_TO_NPC: dialog tree to run. */
  dialog: string;
  /**
   * SURVIVE_TIMER: how long; WAIT_AT: how long to stay; LOOK_AT: how long to look; FOLLOW: how
   * long it may be lost from sight; RACE: the count; VISIT_ALL: how long to stand at each stop;
   * SPRAY: how long the water must be on it.
   */
  seconds: number;
  /** SURVIVE_TIMER: losing the police ends it too. */
  orWantedCleared: boolean;
  /** Arrival only counts while the wanted level is at most this. */
  maxWanted: number;
  /** DELIVER_VEHICLE: this tagged NPC must be on board, or stand in the spot with you (walked there). */
  withNpc: string;
  /**
   * The place is not shown: no marker, no arrow, only how warm the player is getting, and
   * `clues` one after another (`QUEST_TUNING.hidden`); after the last the marker appears.
   */
  hidden: boolean;
  clues: string[];
  /** VISIT_ALL: the places to come to, in any order. */
  stops: AnchorSpec[];
  /** FOLLOW / RACE: how hard the other car drives (1: its usual). */
  pace: number;
  /** ASK_ALL / CHOOSE_ONE: the people to talk to. */
  people: StepPerson[];
}

/**
 * The kind fields a step must have and may have. The rest are `never`, so typed definitions cannot give a
 * field its step ignores, while code may still read any field of a step of any kind.
 */
type Takes<Must extends keyof KindFields = never, May extends keyof KindFields = never> =
  Pick<KindFields, Must> & Partial<Pick<KindFields, May>> & { [F in Exclude<keyof KindFields, Must | May>]?: never };

/** What each kind of step takes beside `StepBase`. A new kind in `QuestStepType` does not compile without its line here. */
interface StepTakes {
  /** Somewhere, or only so high or so low (a take-off), which has no place to arrive at. */
  GO_TO_LOCATION: Takes<'at', 'radius' | 'tag' | 'maxWanted' | 'hidden' | 'clues'> | (Takes & ({ above: number } | { below: number }));
  /** `at` only names the place in its line: the marker is the person. With `hidden` they hide near `at`: no marker, how warm, the clues. */
  TALK_TO_NPC: Takes<'tag' | 'dialog', 'at' | 'hidden' | 'clues'>;
  /** One car, or any of a type. */
  STEAL_VEHICLE: Takes<'tag', 'vehicleType' | 'at' | 'radius' | 'search'> | Takes<'vehicleType', 'tag' | 'at' | 'radius' | 'search'>;
  LOSE_WANTED_LEVEL: Takes;
  /** A car brought, someone carried, or both. */
  DELIVER_VEHICLE: Takes<'at' | 'tag', 'withNpc' | 'radius' | 'maxWanted'> | Takes<'at' | 'withNpc', 'tag' | 'radius' | 'maxWanted'>;
  SURVIVE_TIMER: Takes<'seconds', 'orWantedCleared'>;
  FIND_ITEM: Takes<'at' | 'tag', 'radius'>;
  WAIT_AT: Takes<'at', 'radius' | 'seconds' | 'hidden' | 'clues'>;
  LOOK_AT: Takes<'at', 'radius' | 'seconds' | 'hidden' | 'clues'>;
  PHOTO_OF: Takes<'at', 'radius' | 'hidden' | 'clues'>;
  VISIT_ALL: Takes<'stops', 'radius' | 'seconds'>;
  FOLLOW: Takes<'at' | 'tag', 'radius' | 'seconds' | 'pace'>;
  RACE: Takes<'at' | 'tag', 'radius' | 'seconds' | 'pace'>;
  WRECK_VEHICLE: Takes<'tag'>;
  LEAVE_VEHICLE: Takes<'tag'>;
  COLLECT: Takes<'tag', 'at' | 'radius' | 'search'>;
  /** `at` only names the place in its line. */
  CATCH: Takes<'tag', 'at'>;
  SHADOW: Takes<'tag' | 'at', 'radius' | 'seconds' | 'pace'>;
  /** `at` only names the place in its line: the markers are the people. */
  ASK_ALL: Takes<'people', 'at'>;
  CHOOSE_ONE: Takes<'people', 'at'>;
  /** `at` only names the place in its line: the marker is the people. */
  PICK_UP: Takes<'tag', 'at' | 'radius'>;
  /** `at` only names the place in its line. */
  LIFT_VEHICLE: Takes<'tag', 'at'> & { inVehicle: string };
  SPRAY: (Takes<'at' | 'seconds'> | Takes<'tag' | 'seconds'>) & { inVehicle: string };
}

/** One plain object type for each member of a union, so that errors name fields, not helpers. */
type Flat<T> = T extends unknown ? { [F in keyof T]: T[F] } : never;

/** A step of a quest: its `type` says which fields it must have and which it may. */
export type QuestStepDef = { [K in QuestStepType]: Flat<{ type: K } & StepBase & StepTakes[K]> }[QuestStepType];
/** The steps of one kind (or of a few). */
export type StepOf<K extends QuestStepType> = Extract<QuestStepDef, { type: K }>;

/**
 * What the quest machine runs: a story mission below, or a job made up on the street
 * (`systems/JobGenerator.ts` from `src/data/jobs.ts`). Plain data, so it can be saved
 * and sent to another player.
 */
export interface QuestDef {
  id: string;
  title: string;
  tagline: string;
  /** Character id of who gave it (pages the player when it ends). */
  giver: string;
  reward: number;
  steps: QuestStepDef[];
  completeText: string;
  failText: string;
  /** Seconds for the whole quest: it fails when they run out (`{time}` shows them). */
  limit?: number;
  /**
   * The player carries something that breaks (jars, a cake): each knock of the car they
   * drive at `speed` metres a second or more counts, and the `knocks + 1`th fails it.
   * `from`: only from that step on (its index), when they take it later than at the start.
   */
  fragile?: { knocks: number; speed: number; from?: number; /** In place of failing when it breaks (as a step's `orElse`). */ orElse?: StepAction[] };
  /**
   * How else it may end: the first whose `if` was noted in the quest is told in place of
   * `completeText`, and paid in place of `reward` when it names one.
   */
  endings?: QuestEnding[];
  /**
   * How it ended is remembered by the player's save (the last `QUEST_MEMORY.most` such quests),
   * for a later quest to recall.
   */
  remembered?: boolean;
  /**
   * What the player did before, noted as the quest begins: a fact, and what must be remembered
   * for it (`<quest id>`: they completed that quest; `<quest id>:<ending>`: with that ending,
   * `<quest id>:` the plain one). It changes how the quest goes like any other fact, so the
   * quest is whole with and without it.
   */
  recalls?: Record<string, string>;
  /**
   * It gives way: another quest can be started while it runs, and puts it aside with nothing
   * said (a mission of the daily paper, which is always there to go back to).
   */
  yields?: boolean;
}

/** Another end of a quest, for whoever chose or did what `if` names. */
export interface QuestEnding {
  if: string;
  completeText: string;
  reward?: number;
}

/** A story mission: offered on a phone booth, unlocked by the missions before it. */
export interface StoryQuestDef extends QuestDef {
  /** The booth it rings on (`BOOTHS` in `src/data/booths.ts`): on a map without that booth it is not played. */
  booth: string;
  /** Quest ids that must be completed first. */
  requires: string[];
  /** Dialog tree played when the phone is answered. */
  offer: string;
  /** Its painted cover, over the screen as it starts, and the picture of its good end. */
  cover?: ArtName;
  finale?: ArtName;
  /**
   * Places that must be on the map for it to be played at all (an airport's spots, which only
   * the city's map holds): elsewhere it is not offered.
   */
  needs?: AnchorSpec[];
}

const rel = (u: number, v: number, snap: AnchorSpec['snap'] = 'road'): AnchorSpec => ({ kind: 'rel', u, v, snap });

// ---- shared places (real Poligona names; `fallback` keeps them valid on any map) ----
const MALL_LOT: AnchorSpec = { kind: 'landmark', name: 'Electrip - The Mall outdoor parking', snap: 'yard', fallback: rel(0.42, 0.9, 'yard') };
const ANDY_YARD: AnchorSpec = { kind: 'road', name: 'Иван Абаджиев', t: 0.22, snap: 'yard', fallback: rel(0.45, 0.45, 'yard') };
const GABCO: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'road', fallback: rel(0.3, 0.3) };
const GABCO_CURB: AnchorSpec = { kind: 'landmark', name: 'Gabco', snap: 'curb', fallback: rel(0.3, 0.3, 'curb') };
// the forecourt of the hotel across the boulevard, where a taxi sets a guest down: no tree's crown
// within 16 m of it (the street by pizzeria „Liguria“, where Doncho got out before, lies under a
// grove, which Google's city makes a wall of)
const NOVOTEL: AnchorSpec = { kind: 'landmark', name: 'Novotel', snap: 'road', label: 'хотел „Новотел“', fallback: rel(0.08, 0.8) };
const CAB_SPOT: AnchorSpec = { kind: 'landmark', name: 'McDonald', snap: 'yard', fallback: rel(0.25, 0.72, 'yard') };
const KIRO_YARD: AnchorSpec = { kind: 'road', name: 'Петър Протич', t: 0.72, snap: 'yard', fallback: rel(0.55, 0.52, 'yard') };
const KIRO_SPOT: AnchorSpec = { kind: 'near', of: KIRO_YARD, dist: 7, bearing: 40, snap: 'none' };
/** “The bag is by the garages”: a short walk from where Kiro stands. */
const STASH_SPOT: AnchorSpec = { kind: 'near', of: KIRO_YARD, dist: 12, bearing: 220, snap: 'none' };
const STOYAN_GARAGE: AnchorSpec = { kind: 'road', name: 'Проф. Петър Мутафчиев', t: 0.6, snap: 'curb', fallback: rel(0.35, 0.42, 'curb') };
const PRINT_WORKS: AnchorSpec = { kind: 'landmark', name: 'Печатница на БНБ', snap: 'curb', fallback: rel(0.84, 0.86, 'curb') };
const CASH_CENTRE: AnchorSpec = { kind: 'landmark', name: 'Касов център на БНБ', snap: 'yard', fallback: rel(0.82, 0.76, 'yard') };
// mission 2 is played at Sofia airport, where its booth is too: a place only the city's map holds (`needs`)
const JET_STAND: AnchorSpec = { kind: 'airport', airport: 'sofia', spot: 'apron', snap: 'none' };
const ESCORT_SPOT: AnchorSpec = { kind: 'near', of: JET_STAND, dist: 34, bearing: 72, snap: 'none' };
const MALL: AnchorSpec = { kind: 'landmark', name: 'The Mall', snap: 'none', fallback: rel(0.42, 0.9, 'none') };
const POLIGONA: AnchorSpec = { kind: 'landmark', name: 'кв. Полигона', snap: 'none', fallback: rel(0.3, 0.45, 'none') };
// ---- Act 1, chapter 2: Дружба (docs/tasks/story.md). The lake is not on the map as water, so
// nothing stands in it: the trailer is parked on ul. Tirana by its south shore.
const LAKE_INN: AnchorSpec = { kind: 'landmark', name: 'Бирария "Царското"', id: 336952774, snap: 'none' };
const ENGINE_SPOT: AnchorSpec = { kind: 'road', name: 'Кръстю Пастухов', t: 0.8, snap: 'lane', label: 'спирка „Езерото“', fallback: rel(0.78, 0.6, 'lane') };
const BATTERIES_SPOT: AnchorSpec = { ...LAKE_INN, snap: 'park', label: 'езерото в Дружба', fallback: rel(0.86, 0.58, 'park') };
const ANGLER_SPOT: AnchorSpec = { kind: 'near', of: LAKE_INN, dist: 60, bearing: 270, snap: 'open', label: 'езерото в Дружба', fallback: rel(0.85, 0.57, 'open') };
// „Паякът на справедливостта“: a quiet street of Дружба with nothing of Google's trees over the kerb
const BLOCK_70: AnchorSpec = { kind: 'landmark', name: 'бл. 70', id: 167327234, snap: 'none' };
const TOW_SPOT: AnchorSpec = { kind: 'landmark', name: 'бл. 61', id: 19790922, snap: 'lane', label: 'бл. 61', fallback: rel(0.76, 0.66, 'lane') };
const GARAGE_KERB: AnchorSpec = { ...BLOCK_70, snap: 'park', label: 'бл. 70', fallback: rel(0.88, 0.66, 'park') };
const GARAGE_DOOR: AnchorSpec = { kind: 'near', of: GARAGE_KERB, dist: 6, bearing: 33, snap: 'open', label: 'бл. 70', fallback: rel(0.88, 0.655, 'open') };
// „Снимка за Фейсбук“: the lake's shore, then the same open streets
const ZHORO_SPOT: AnchorSpec = { kind: 'near', of: LAKE_INN, dist: 40, bearing: 270, snap: 'open', label: 'езерото в Дружба', fallback: rel(0.86, 0.575, 'open') };
const BLOCK_75: AnchorSpec = { kind: 'landmark', name: 'бл. 75', id: 167327239, snap: 'none' };
const GREYS_SPOT: AnchorSpec = { ...BLOCK_75, snap: 'open', label: 'бл. 75', fallback: rel(0.91, 0.68, 'open') };
const ENTRANCE_1: AnchorSpec = { ...BLOCK_70, snap: 'road', label: 'бл. 70', fallback: rel(0.88, 0.66, 'road') };
const ENTRANCE_2: AnchorSpec = { ...TOW_SPOT, snap: 'road' };
const GREYS_AWAY: AnchorSpec = { kind: 'road', name: 'Кръстю Пастухов', t: 0.15, snap: 'road', fallback: rel(0.7, 0.5, 'road') };
const SAFEHOUSE: AnchorSpec = { kind: 'road', name: 'Посланик Джеймс Пардю', t: 0.5, snap: 'yard', fallback: rel(0.35, 0.16, 'yard') };

export const QUESTS: StoryQuestDef[] = [
  {
    id: 'tsarigradsko_boost',
    title: 'Купето от Мола',
    tagline: 'Горещо купе, гръмка аларма и четири ленти булевард.',
    giver: 'andy',
    booth: 'poligona',
    requires: [],
    reward: 1500,
    offer: 'offer_boost',
    cover: 'kupeto-cover',
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'boost_coupe', at: MALL_LOT,
        text: 'Отмъкни спортното купе от паркинга на Мола до Цариградско шосе',
        onStart: [{ do: 'spawnVehicle', tag: 'boost_coupe', vehicle: 'coupe', at: MALL_LOT, color: '#d92b3a' }],
        onDone: [
          { do: 'setWanted', level: 2, mode: 'atLeast', hold: 6 },
          { do: 'message', from: 'andy', text: 'Тая аларма пее на всяка патрулка по булеварда. Отърви се от тях, преди да наближиш портата ми.' },
        ],
      },
      { type: 'LOSE_WANTED_LEVEL', text: 'Избягай от полицията — скрий се от погледа им, докато звездите изгаснат', protect: ['boost_coupe'] },
      {
        type: 'DELIVER_VEHICLE', tag: 'boost_coupe', at: ANDY_YARD, radius: 7, maxWanted: 0, protect: ['boost_coupe'],
        text: 'Закарай купето в двора на Анди до ул. {place}',
      },
    ],
    completeText: 'Драскотините ще ги излъскам. Ето ти дела — и портата ми винаги е отворена за теб.',
    failText: 'Купето е за скрап. Анди не си вдига телефона.',
  },
  {
    id: 'vip_jet',
    title: 'Самолетът на Сандо Киборга',
    tagline: 'Частен самолет, малко време и цял квартал, който гледа нагоре.',
    giver: 'andy',
    // it rings at the airport: the first time the player drives there, and with it done the
    // booth is theirs, the second of the line
    booth: 'airport',
    requires: ['tsarigradsko_boost'],
    needs: [JET_STAND],
    reward: 2500,
    offer: 'offer_jet',
    cover: 'samoletat-cover',
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'vip_jet', at: JET_STAND, within: 60,
        text: 'Качи се в черния самолет на Киборга до кабината, преди той да дойде — {time}',
        onStart: [
          { do: 'spawnVehicle', tag: 'vip_jet', vehicle: 'pc12', at: JET_STAND, color: '#23262c' },
          { do: 'spawnVehicle', tag: 'escort', vehicle: 'gangcar', at: ESCORT_SPOT },
        ],
        onDone: [
          { do: 'setWanted', level: 2, mode: 'atLeast', hold: 15 },
          { do: 'chase', tag: 'guards', vehicle: 'gangcar', count: 2 },
          { do: 'message', from: 'andy', text: 'Вътре си! Охраната те видя и летищната полиция идва. Не мисли — засили го и излитай!' },
        ],
      },
      {
        type: 'GO_TO_LOCATION', by: ['plane'], above: 60, protect: ['vip_jet'],
        text: 'Излети! Засили самолета и дръпни нагоре',
        onDone: [{ do: 'message', from: 'andy', text: 'Летиш, бе! Сега мини ниско над квартала — нека целият квартал те види.' }],
      },
      {
        type: 'VISIT_ALL', stops: [MALL, POLIGONA, ANDY_YARD], radius: 90, by: ['plane'], below: 200, protect: ['vip_jet'],
        text: 'Прелети ниско над Полигона: над Мола, над блоковете и над двора на Анди',
        onDone: [{ do: 'message', from: 'andy', text: 'Видяхме те! Целият блок излезе по балконите. Под седалката има парашут: вдигни се малко и скачай. Самолетът да пада, където ще.' }],
      },
      {
        // out of it in the air under the parachute, or landed and out: either way it burns next
        type: 'LEAVE_VEHICLE', tag: 'vip_jet', protect: ['vip_jet'],
        text: 'Скочи от самолета с парашута',
        onDone: [
          { do: 'ignite', tag: 'vip_jet', seconds: 2 },
          { do: 'message', from: 'andy', text: 'Скочи! Моторът му пламна и пада сам. Гледай само къде ще стъпиш.' },
        ],
      },
      {
        type: 'WRECK_VEHICLE', tag: 'vip_jet',
        text: 'Самолетът на Киборга пада — изчакай го да гръмне',
        onDone: [
          { do: 'setWanted', level: 1, mode: 'atLeast', hold: 5 },
          { do: 'message', from: 'dispatch', text: 'До всички екипи: паднал частен самолет, празен. Пострадали няма. Търсим пилота, скочил е с парашут.' },
        ],
      },
      {
        type: 'LOSE_WANTED_LEVEL', text: 'Изчезни и ти — изгуби полицията',
        // the airport's booth is theirs with this: the line between the two opens (game/Line.ts)
        onDone: [{ do: 'message', from: 'mira', text: 'Тук е Мира. Кабината на летището е твоя, както онази в Полигона. Вдигаш слушалката на едната и след пет секунди си на другата. Двеста долара на скок: жиците не се плащат сами.' }],
      },
    ],
    completeText: 'Самолетът на Киборга е пепел, а той си стои на летището с куфарите. Видя ли квартала отгоре? Това е само началото: Киборга още иска площадката ни.',
    failText: 'Киборга излетя за Дубай. Анди мълчи в слушалката.',
  },
  {
    id: 'yellow_cab_hustle',
    title: 'Жълтото такси',
    tagline: 'Никой не поглежда жълто такси два пъти. Но някой следи пътника.',
    giver: 'rumi',
    booth: 'poligona',
    requires: ['tsarigradsko_boost'],
    reward: 2200,
    offer: 'offer_cab',
    cover: 'taksito-cover',
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'cab', vehicleType: 'taxi', at: CAB_SPOT,
        text: 'Отмъкни жълто такси — едно чака на запален мотор до Макдоналдс',
        onStart: [{ do: 'spawnVehicle', tag: 'cab_spare', vehicle: 'taxi', at: CAB_SPOT }],
      },
      {
        type: 'GO_TO_LOCATION', at: GABCO, radius: 9, inVehicle: 'cab', protect: ['cab'],
        text: 'Вземи куриера Дончо от пощата на {place}',
        onStart: [{ do: 'spawnNpc', tag: 'courier', npc: 'courier', at: GABCO_CURB, character: 'doncho' }],
        onDone: [
          { do: 'follow', tag: 'courier' },
          { do: 'message', from: 'doncho', text: 'Ти ли си таксито? Карай. И не давай на черните коли да ни притиснат.' },
        ],
      },
      {
        type: 'SURVIVE_TIMER', seconds: 40, protect: ['cab'],
        text: 'Колите на Кирчо са по петите ти! Не спирай — {time}',
        onStart: [
          { do: 'chase', tag: 'tail', vehicle: 'gangcar', count: 2 },
          { do: 'message', from: 'rumi', text: 'Две коли току-що излязоха зад теб. Искат да те притиснат и да вземат пратката. Не спирай, моето момче!' },
        ],
      },
      {
        type: 'DELIVER_VEHICLE', tag: 'cab', withNpc: 'courier', at: NOVOTEL, radius: 8, protect: ['cab'],
        text: 'Остави Дончо пред {place}, от другата страна на булеварда',
        onDone: [{ do: 'dismiss', tag: 'courier' }],
      },
    ],
    completeText: 'Пътникът е доставен, апаратът — платен. Караш като покойния ми мъж — бързо и право към белята.',
    failText: 'Пътникът така и не пристигна. Радио 91 замлъкна.',
  },
  {
    id: 'panelka_shakedown',
    title: 'Касата на блока',
    tagline: 'Касата на блока изчезна. Кирчо Малкия си седи върху нея.',
    giver: 'stoyan',
    booth: 'poligona',
    requires: ['yellow_cab_hustle'],
    reward: 3000,
    offer: 'offer_shakedown',
    cover: 'kasata-cover',
    finale: 'kasata-finale',
    steps: [
      {
        type: 'GO_TO_LOCATION', at: KIRO_YARD, radius: 16,
        text: 'Намери тайфата на Кирчо в дворовете до ул. {place}',
        onStart: [
          { do: 'spawnNpc', tag: 'kiro', npc: 'boss', at: KIRO_SPOT, character: 'kiro' },
          { do: 'spawnNpc', tag: 'kiro_crew', npc: 'crew', at: KIRO_SPOT, count: 3 },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'shakedown_confront',
        text: 'Убеди Кирчо Малкия да върне парите',
      },
      {
        type: 'GO_TO_LOCATION', at: STASH_SPOT, radius: 2.4, tag: 'stash',
        text: 'Вземи торбата с парите на блока до гаражите',
        onStart: [
          { do: 'spawnPickup', tag: 'stash', pickup: 'stash', at: STASH_SPOT },
          { do: 'dismiss', tag: 'kiro_crew' },
        ],
      },
      { type: 'GO_TO_LOCATION', at: STOYAN_GARAGE, radius: 6, text: 'Занеси торбата на Големия Брад на ул. {place}' },
    ],
    completeText: 'Всичко е тук, до стотинка. Асансьорът пак не работи, ама блокът спи по-спокойно. Ела на кафе, когато искаш.',
    failText: 'Торбата остава у Кирчо. Големият Брад дръпва пердетата.',
  },
  {
    id: 'midnight_escape',
    title: 'Среднощно бягство',
    tagline: 'Пипнеш ли печатницата, всяка сирена в София се събужда.',
    giver: 'mira',
    booth: 'poligona',
    requires: ['panelka_shakedown'],
    reward: 5000,
    offer: 'offer_escape',
    cover: 'byagstvo-cover',
    steps: [
      {
        type: 'GO_TO_LOCATION', at: PRINT_WORKS, radius: 7,
        text: 'Пипни задната рампа на печатницата на БНБ',
        onStart: [
          { do: 'setTime', phase: 'night' },
          { do: 'spawnVehicle', tag: 'getaway_van', vehicle: 'van', at: CASH_CENTRE, color: '#4a4f55' },
        ],
        onDone: [
          { do: 'setWanted', level: 3, mode: 'atLeast', hold: 45 },
          { do: 'message', from: 'dispatch', text: 'До всички екипи: тиха аларма в печатницата на БНБ. Заподозреният е пеша. Всички свободни коли — към печатницата.' },
        ],
      },
      { type: 'STEAL_VEHICLE', tag: 'getaway_van', at: CASH_CENTRE, text: 'Скочи в сивия бус за бягство до касовия център', protect: ['getaway_van'] },
      {
        type: 'SURVIVE_TIMER', seconds: 45, orWantedCleared: true, protect: ['getaway_van'],
        text: 'Не им се давай, докато заглушителят на Мира не заработи — {time}',
        onDone: [
          { do: 'setWanted', level: 1, mode: 'atMost' },
          { do: 'message', from: 'mira', text: 'Заглушителят работи. Диспечерът е сляп — изгуби последните и се прибирай.' },
        ],
      },
      { type: 'LOSE_WANTED_LEVEL', text: 'Изгуби последните патрулки', protect: ['getaway_van'] },
      {
        type: 'DELIVER_VEHICLE', tag: 'getaway_van', at: SAFEHOUSE, radius: 7, maxWanted: 0, protect: ['getaway_van'],
        text: 'Паркирай буса в скривалището до ул. {place}',
      },
    ],
    completeText: 'Четирийсет и пет секунди, три звезди, нула арести. Тая нощ Полигона е твоя. Не звъни повече на този номер.',
    failText: 'Бусът така и не стигна. Номерът на Мира вече е изключен.',
  },
  {
    // the first of Дружба: the fire engine's cannon, and the first choice the end of Act 1 recalls
    id: 'druzhba_flood',
    title: 'Потоп в Дружба',
    tagline: 'Хладилно ремарке, което пуши, и инвеститор, който не иска пожарникари.',
    giver: 'mira',
    booth: 'druzhba',
    requires: ['midnight_escape'],
    reward: 6000,
    offer: 'offer_flood',
    cover: 'potop-cover',
    remembered: true,
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'engine', at: ENGINE_SPOT,
        text: 'Вземи пожарната на булеварда до {place}: ключът е на таблото',
        onStart: [
          { do: 'spawnVehicle', tag: 'engine', vehicle: 'firetruck', at: ENGINE_SPOT, keys: true },
          { do: 'spawnVehicle', tag: 'batteries', vehicle: 'reefer', at: BATTERIES_SPOT, color: '#e9edf0' },
          { do: 'message', from: 'dusk', text: 'Ало, човекът на Сандо? Мелън Дъск. Батериите ми са на хладно до езерото и въпреки това пушат. Имате ли в България вода? Донесете.' },
        ],
        onDone: [{ do: 'message', from: 'dusk', text: 'Чувам сирена. Казах тихо. Добре, нека поне е бързо.' }],
      },
      {
        type: 'SPRAY', tag: 'batteries', inVehicle: 'engine', seconds: 6, within: 120, protect: ['engine'],
        text: 'Изгаси ремаркето с батериите до езерото с водното оръдие — {time}',
        onStart: [{ do: 'ignite', tag: 'batteries', seconds: 150 }],
        onDone: [
          { do: 'spawnNpc', tag: 'angler', npc: 'pensioner', at: ANGLER_SPOT, character: 'ribar' },
          { do: 'message', from: 'dusk', text: 'Спря да пуши. Отлично. Един рибар гледаше през цялото време. Поговорете с него, както се говори с рибари тук.' },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'angler', dialog: 'flood_witness', at: ANGLER_SPOT,
        text: 'Говори с рибаря край {place}: видял е всичко',
      },
      {
        type: 'LOSE_WANTED_LEVEL',
        text: 'Изгуби полицията: нямаш разрешително за мокрене на чужда инвестиция',
        onStart: [
          { do: 'setWanted', level: 2, mode: 'atLeast', hold: 10 },
          { do: 'message', from: 'dispatch', text: 'До всички екипи: при езерото в Дружба лице с пожарна мокри чужда инвестиция без разрешително. Пожарната се води на закуска.' },
        ],
        // the booth of Дружба is theirs with this: the third of the line
        onDone: [{ do: 'message', from: 'mira', text: 'Чисто си. Кабината в Дружба вече е твоя: вдигаш слушалката в Полигона и след пет секунди си тук. А докато ти гасеше, Дъск каза нещо: мястото до езерото му го е „уредил Сандо“.' }],
      },
    ],
    completeText: 'Рибарят вече разказва на половин Дружба. До довечера целият квартал ще знае какво кисне край езерото му. Дъск е бесен, а аз научих името на фирмата му от три различни баби.',
    endings: [{ if: 'hush', completeText: 'Рибарят мълчи, Дъск плаща, езерото пак е тихо. Киборга ще чуе, че „неговият човек“ се справя. Засега това ни върши работа.', reward: 7500 }],
    failText: 'Ремаркето изгърмя и половин Дружба остана без ток. Дъск търси Киборга, а Киборга търси теб.',
  },
  {
    // the tow truck's crane; the choice is where the prototype goes, and either way says what
    // the crate in its bed is for
    id: 'druzhba_tow',
    title: 'Паякът на справедливостта',
    tagline: 'Чужд прототип, сърдит дядо и два паяка за една кола.',
    giver: 'doncho',
    booth: 'druzhba',
    requires: ['druzhba_flood'],
    reward: 6500,
    offer: 'offer_tow',
    cover: 'payakat-cover',
    remembered: true,
    steps: [
      {
        type: 'STEAL_VEHICLE', tag: 'tow', at: TOW_SPOT,
        text: 'Вземи паяка до {place}: ключът е на сенника',
        onStart: [
          { do: 'spawnVehicle', tag: 'tow', vehicle: 'towtruck', at: TOW_SPOT, keys: true },
          { do: 'spawnVehicle', tag: 'proto', vehicle: 'cyberdrag', at: GARAGE_KERB },
          { do: 'spawnNpc', tag: 'oldman', npc: 'pensioner', at: GARAGE_DOOR, character: 'dyado' },
          { do: 'message', from: 'doncho', text: 'Паякът е до бл. 61, шофьорът му обядва до два. Дядото стои пред гаража и не мърда. Първо говори с него: на тая улица той решава кой какво вдига.' },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'oldman', dialog: 'tow_owner', at: GARAGE_DOOR,
        text: 'Говори с дядото пред гаража до {place}',
      },
      {
        type: 'LIFT_VEHICLE', tag: 'proto', inVehicle: 'tow', at: GARAGE_KERB, within: 100, protect: ['tow', 'proto'],
        text: 'С паяка вдигни СайбърДрага, преди да е дошъл общинският — {time}',
        onStart: [{ do: 'message', from: 'doncho', text: 'Общинският паяк вече е на булеварда. Спри плътно до СайбърДрага и кранът сам ще го вземе.' }],
        onDone: [
          { do: 'setWanted', level: 2, mode: 'atLeast', hold: 10 },
          { do: 'message', from: 'dispatch', text: 'До всички екипи: в Дружба неизвестен паяк е вдигнал автомобил, предназначен за вдигане от общински паяк. Нарушен е редът на вдигане.' },
        ],
      },
      {
        type: 'LOSE_WANTED_LEVEL', protect: ['tow', 'proto'],
        text: 'Изгуби полицията: нарушил си реда на вдигане',
      },
      {
        type: 'DELIVER_VEHICLE', tag: 'proto', inVehicle: 'tow', at: ANDY_YARD, radius: 14, maxWanted: 0, unless: 'dusk', protect: ['tow', 'proto'],
        text: 'Закарай СайбърДрага в двора на Анди до ул. {place}',
        onDone: [{ do: 'message', from: 'andy', text: 'Отворих сандъка отзад. Вътре е табела: „Стартова площадка Полигона. Влизането забранено.“ Нашата площадка, бе! Някой вече я е продал.' }],
      },
      {
        type: 'DELIVER_VEHICLE', tag: 'proto', inVehicle: 'tow', at: BATTERIES_SPOT, radius: 14, maxWanted: 0, if: 'dusk', protect: ['tow', 'proto'],
        text: 'Върни СайбърДрага на „Спейс Кекс“: чакат го на брега при {place}',
        onDone: [{ do: 'message', from: 'dusk', text: 'Благодаря. Сандъкът е цял, табелата също: „Стартова площадка Полигона“. Сандо каза, че теренът е уреден. Вие отдавна ли работите при него?' }],
      },
    ],
    completeText: 'Чувам, че прототипът бил в двора на Анди, на трупчета. Аз там не съм го карал, аз съм само куриер. На „Спейс Кекс“ казах, че го е вдигнал общинският. Повярваха: паякът всичко вдига.',
    endings: [{ if: 'dusk', completeText: 'Прототипът е пак при тях, сандъкът е цял, Дъск е доволен. Плати и на дядото, „за безпокойството“. Аз пак не питам какво има в сандъка. Ама вече знам.', reward: 8000 }],
    failText: 'Общинският паяк го вдигна пръв. СайбърДрагът е на наказателния паркинг, между един москвич и една каравана.',
  },
  {
    // someone caught on foot, a photo, a scooter behind a van that stops at every entrance; the
    // choice is who gets the picture. Сивите are seen for the first time, and nobody goes near them
    id: 'druzhba_photo',
    title: 'Снимка за Фейсбук',
    tagline: 'Жоро снима всичко. Тоя път сам е изтрил снимката.',
    giver: 'mira',
    booth: 'druzhba',
    requires: ['druzhba_tow'],
    reward: 6000,
    offer: 'offer_photo',
    cover: 'snimka-cover',
    remembered: true,
    steps: [
      {
        type: 'CATCH', tag: 'zhoro', at: ZHORO_SPOT, onFoot: true,
        text: 'Настигни Жоро край {place} — пеша',
        onStart: [
          { do: 'spawnNpc', tag: 'zhoro', npc: 'civilian', at: ZHORO_SPOT, character: 'zhoro' },
          { do: 'message', from: 'mira', text: 'Жоро е на пейките край езерото, със зелена шапка и телефон в ръка. Щом те види, ще хукне: мисли, че всички са от „тях“.' },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'zhoro', dialog: 'photo_zhoro',
        text: 'Говори с Жоро',
        onDone: [
          { do: 'spawnVehicle', tag: 'greys', vehicle: 'transporter', color: '#8d9196', at: GREYS_SPOT },
          { do: 'spawnVehicle', tag: 'moto', vehicle: 'pcx', at: BATTERIES_SPOT, keys: true },
          { do: 'walk', tag: 'zhoro', to: ZHORO_SPOT },
        ],
      },
      {
        type: 'STEAL_VEHICLE', tag: 'moto', at: BATTERIES_SPOT,
        text: 'Вземи скутера на Жоро от паркинга при {place}',
      },
      {
        type: 'PHOTO_OF', at: GREYS_SPOT, radius: 40, protect: ['greys'],
        text: 'Снимай сивия бус на тревата до {place} — отвори фото режима и го хвани в средата',
        onDone: [{ do: 'message', from: 'zhoro', text: 'Имаш я! Сега ще тръгнат към следващия вход. Карай след тях, ама отдалече: тия си записват.' }],
      },
      {
        type: 'FOLLOW', tag: 'greys', at: ENTRANCE_1, radius: 70, pace: 0.6, by: ['bike'], protect: ['greys'],
        text: 'Следвай сивия бус със скутера, без да го изпускаш',
        onDone: [{ do: 'message', from: 'mira', text: 'Спряха пред следващия вход. Единият чете от таблет, другият лепи бележка на вратата. Слушам ги: диктуват номера на апартаменти.' }],
      },
      {
        type: 'FOLLOW', tag: 'greys', at: ENTRANCE_2, radius: 70, pace: 0.6, by: ['bike'], protect: ['greys'],
        text: 'Бусът тръгна пак: след него до следващия вход',
        onDone: [
          { do: 'drive', tag: 'greys', to: GREYS_AWAY },
          { do: 'message', from: 'mira', text: 'Чух достатъчно. Обикалят вход по вход и раздават сметки. Адресът за възражения не е на тая планета, проверих два пъти. Върни се при Жоро.' },
        ],
      },
      {
        type: 'TALK_TO_NPC', tag: 'zhoro', dialog: 'photo_choice', at: ZHORO_SPOT,
        text: 'Върни се при Жоро край {place}',
      },
    ],
    completeText: 'Снимката обиколи Дружба за един час. Сивият бус излезе на булеварда към Младост 1, а там има още една кабина. Ще звънне. Сандо е продал площадката на Дъск, Дъск дължи на тия със сметките. Всеки дължи на някого.',
    endings: [
      { if: 'dusk', completeText: 'Дъск видял снимката и пребледнял: казаха ми го трима души поотделно. Плати веднага и пита има ли още. Сивият бус тръгна към Младост 1. Там има кабина. Ще звънне.', reward: 8000 },
      { if: 'sando', completeText: 'Сандо гледал снимката дълго и казал само: „Значи и те са тук.“ После платил, което при него минава за признание. Сивият бус тръгна към Младост 1. Там има кабина.', reward: 7000 },
    ],
    failText: 'Сивият бус се изгуби между блоковете. Утре на всеки вход ще има бележка, а снимка няма.',
  },
];

export const QUEST_BY_ID: Record<string, StoryQuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
