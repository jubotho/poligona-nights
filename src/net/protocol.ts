import type { DailyIssue } from '../data/daily';
import type { Action } from '../core/InputManager';
import type { StatsTold } from './statsTold';
import type { DialogNode } from '../data/dialogs';
import type { QuestDef } from '../data/quests';
import type { QuestMarker } from '../systems/QuestSystem';
import type { IntelMarker } from '../entities/Entity';
import type { WorldTold } from '../Game';
import type { CityState } from '../game/CityGoal';
import type { GarageCar } from '../game/Garage';
import type { Intent } from '../game/Intents';
import type { Cue } from './SoundCues';

/**
 * The messages between a browser and the game server, as JSON over `/ws`. The server
 * decides everything; a browser sends what its player does and draws what it is told.
 * Numbers in the rows below are world px and radians unless said.
 */

/** The commands held down that a step carries (the rest are presses: `Intent`s). */
export const HELD: readonly Action[] = ['up', 'down', 'left', 'right', 'action', 'run', 'spray', 'fire'];

/** The held commands of one fixed step (60 a second), in step order. */
export interface StepCmd {
  /** Held actions (`InputManager`, of `HELD`). */
  held: Action[];
  /** A phone's walking stick, -1..1. */
  stick: [number, number];
  /** Where the player looks: yaw, pitch; and the point aimed at. */
  look: [number, number, number, number];
}

export type ClientMsg =
  /**
   * Come into the shared world as `name`: `make`, a new player of that name with `password`
   * (НОВ ИГРАЧ, `PLAYERS`), who starts from nothing; else in under the name (ВХОД) with its
   * password, or with `device` alone: what the server gave this browser for the name when it
   * last let it in (with it, it may also take the name over from a line that went quiet).
   * `guest` (ИГРАЙ КАТО ГОСТ): no password; back in as the guest `name` the server gave this
   * browser, with its `device`, or in as a new guest (`name` empty).
   * A page of a build before passwords sends `pin` (and before PINs, neither): it is told
   * only the build, so that it loads the newest page.
   */
  | { t: 'join'; name: string; password?: string; make?: boolean; device?: string; guest?: boolean; touch: boolean; pin?: string; back?: boolean }
  /** Steps `seq` .. `seq + steps.length - 1`, and what the player did since the last message. */
  /** `steps` are for steps `seq`, `seq + 1`…; each intent names the step it happened before. */
  | { t: 'cmd'; seq: number; steps: StepCmd[]; intents: [step: number, it: Intent][] }
  /** Still here (a hidden page draws no frames, so sends no steps). */
  | { t: 'ping' };

export type Refusal = 'full' | 'name' | 'taken' | 'unknown' | 'password' | 'weak' | 'device' | 'slow' | 'here' | 'down';

export type ServerMsg =
  /** You are in, as `name`; the map the server plays on (its bake's id) and what it placed on it. */
  /**
   * `fresh`: a new player, the name theirs from now on with their password; `device`: this
   * browser's key for the name, to come in with next time; `guest`: the name is a guest's,
   * which only this browser comes in under. A page of a build before
   * passwords is answered with `you: 0`, only so that it loads the newest page.
   */
  | { t: 'welcome'; you: number; name: string; map: string; build: string; told: WorldTold; fresh?: boolean; device?: string; guest?: boolean }
  /**
   * Not in: the world is full, the name is no name, someone else's (НОВ ИГРАЧ), no player's
   * (ВХОД), the password is wrong, too easy for a new name, this device is no longer the
   * name's (the password is asked), wrong passwords from here wait `wait` seconds more, the
   * name plays now, or the server cannot reach the players it remembers (`Shut` in
   * `server/players.ts`).
   */
  | { t: 'refused'; reason: Refusal; wait?: number }
  | Snapshot;

/**
 * A vehicle as it moves: [id, x, y, angle, vx, vy, steerAngle, flags, health, skid,
 * driverSlot, spin, throttle, steer, brake]: everything its physics moves from, and the
 * controls it is driven with, so a browser can move it on ahead of the server. A plane
 * goes on with [height, climb (px, px/s), bank, throttle lever, pitch control] (`Flight`),
 * a fire engine with its roof cannon: [where it points (off the heading), how far it throws (px)] (`Hose`).
 * Written, and its fields' places named (`VR`), in `net/vehicleRow.ts`: read a field by its name there.
 */
export type VehicleRow = [
  id: number, x: number, y: number, angle: number, vx: number, vy: number, steerAngle: number, flags: number, health: number, skid: number, driverSlot: number,
  spin: number, throttle: number, steer: number, brake: number,
  flightZOrHoseYaw?: number, flightVzOrHoseReach?: number, bank?: number, lever?: number, pitch?: number,
];
/** A vehicle the first time a player hears of it, and when one of these changes: [id, def, colour, tag, owner, trailerId, towedById, the radio station it has on]. */
export type VehicleNew = [number, string, string, string, number, number, number, string];
/**
 * A car's dents and lost parts, sent only when they change (and when a player first hears
 * of such a car): [id, rev, parts (`Vehicle.parts`), then for each dent x, y, z (cm, the
 * car's own frame: forward, right, up), which way it was pushed (256ths of a turn), depth
 * (mm)]. See `net/dentRow.ts`.
 */
export type DentRow = number[];
/**
 * A person as they move: [id, x, y, angle, flags (their level in them: `NF_LEVEL_SHIFT`), vehicleId, indoor, z (thrown off a
 * motorbike: the feet's height), ice (their frost: `iceCode`, entities/frost.ts)].
 */
export type NpcRow = [number, number, number, number, number, number, string, number, number];
/** A person the first time: [id, type, look, character, tag, owner]. */
export type NpcNew = [number, string, { shirt: string; pants: string; skin: string; hair: string }, string, string, number];
/** Another player: [slot, hero id, name, x, y, angle, z, vehicleId, flags, indoor, ice (`iceCode`), plays with ice (1), the thrower in hand, their team in freeze tag (0: none), what they have just eaten (`FOODS`, '' nothing)]. */
export type PlayerRow = [number, number, string, number, number, number, number, number, number, string, number, number, string, number, string];
/**
 * A snowball or bolt of frost, told once when it is fired (a browser flies it itself):
 * [id, thrower, x, y, z, vx, vy, vz (px, px/s), the server's time it was fired, the player who fired it (an officer: minus their id),
 * the level it flies on (`Entity.level`)].
 */
/** A patch of ice on the road: [id, x, y, r, born, a banana's peel (1)]. */
export type IceRow = [number, number, number, number, number, number];
export type ShotRow = [number, string, number, number, number, number, number, number, number, number, number];
/** Where one burst: [id, x, y, z, froze someone (1)]. */
export type BurstRow = [number, number, number, number, number];
/**
 * What another player is, as others see it, sent when it changes (and the first time a
 * player is heard of): [slot, title (the id of the achievement they go by, '' none), how
 * many achievements they earned, the counts of `PROFILE`, the newest earned (ids, newest
 * first), the clothes they have on (`wearWord` of each: `game/Wardrobe.ts`)]. See `game/Profile.ts`.
 */
export type WhoRow = [number, string, number, number[], string[], string[]];
/** A pickup: [id, def, x, y, active, tag]. */
export type PickupRow = [number, string, number, number, number, string];

/**
 * The level a thing is on (`Entity.level`: 0 the ground, up to `DECKS.top` on a bridge's
 * deck) rides in its row's flags, two bits from the row's `…_LEVEL_SHIFT`: read it with `levelIn`.
 */
export const levelIn = (flags: number, shift: number): number => (flags >> shift) & 3;

/** Bits of `VehicleRow` flags; its level from bit `VF_LEVEL_SHIFT`. */
export const VF = { wreck: 1, onFire: 2, siren: 4, braking: 8, handbrake: 16, horn: 32, parked: 64, playerOwned: 128, police: 256, crew: 512, ai: 1024, persistent: 2048, throttle: 4096, reverse: 8192, fallen: 16384, spray: 32768, burning: 65536 } as const;
export const VF_LEVEL_SHIFT = 17;
/**
 * Bits of `NpcRow` flags; then, in four bits from `NF_FLING_SHIFT`, the phase of a throw off a
 * motorbike (`flingCode`, entities/Fling.ts: read it with `flingIn`), and over them their level.
 */
export const NF = { moving: 1, fading: 2, hailsYou: 4, police: 8, running: 16, armed: 32 } as const;
export const NF_FLING_SHIFT = 6;
export const NF_LEVEL_SHIFT = 10;
/** Bits of `PlayerRow` flags; then the phase of a throw and their level (as `NF`), and what keeps them in the air (`Air`, two bits). */
export const PF = { dead: 1, moving: 2, running: 4 } as const;
export const PF_FLING_SHIFT = 4;
export const PF_LEVEL_SHIFT = 8;
export const PF_AIR_SHIFT = 10;
/** The phase of a throw in a row's flags, from the row's `…_FLING_SHIFT`. */
export const flingIn = (flags: number, shift: number): number => (flags >> shift) & 15;

/** What only this player is told: their hero, their story, their screen. */
export interface Me {
  /** Their hero: [id, x, y, angle, vx, vy, z, vz, vehicleId, thrown off a motorbike (`flingCode`), the seconds left of its phase, the level they are on, what keeps them in the air (`Air`)]. */
  body: [number, number, number, number, number, number, number, number, number, number, number, number, number];
  /** [health, dead, deadTime, hurtFlash, invuln, cash]. */
  life: [number, number, number, number, number, number];
  /** Their frost: [ice (`iceCode`), seconds no freeze can take them], and the thrower in hand: [id, its load]. */
  frost: [number, number];
  arms: [string, number];
  /** In a round of freeze tag: [team, seconds left, team 1 free, team 1 all, team 2 free, team 2 all]. */
  tag?: [number, number, number, number, number, number];
  /** What they ate that still works: [food, seconds left] (absent: nothing). */
  ate?: [string, number][];
  indoor: string;
  down: [string, number];
  wanted: [number, number, number, number, number, number];
  /**
   * The quest being played; its def comes once in `questDef`. id, step, timer, left (-1:
   * none), time in the step, hint, the step's time left (-1: none), knocks, warning time,
   * warning, the step's marker ([x, y, radius, kind] or null) and what its place is called:
   * worked out by the server, which holds the whole map.
   */
  quest: [string, number, number, number, number, string, number, number, number, string, [number, number, number, QuestMarker['kind']] | null, string] | null;
  questDef?: QuestDef;
  /** The conversation: [tree, node, letters shown, the node's choices offered]; the node comes once in `node`. */
  dialog: [string, string, number, number[]] | null;
  node?: DialogNode;
  prompt: [string, number, number];
  rings: string[];
  /** The line dials between two booths of theirs: [from, to, seconds since] (absent: it does not; `game/Line.ts`). */
  jump?: [string, string, number];
  gps: [number, number, number] | null;
  street: string;
  /** Messages: toasts [text, colour, age], the pager [from, text, age, life], the banner [title, subtitle, colour, age, life, detail, and when it has one its picture, how that is shown]. */
  toasts: [string, string, number][];
  pager: [string, string, number, number] | null;
  banner: [string, string, string, number, number, string, string?, ('' | 'cover' | 'card')?] | null;
  homeCar: number;
  /** Sent when they change: */
  path?: [number, number][];
  completed?: string[];
  flags?: Record<string, string | number | boolean>;
  /** What changed of their stats (`net/statsTold.ts`). */
  stats?: StatsTold;
  /** The achievement they go by ('' none). */
  title?: string;
  garage?: GarageCar[];
  /** The money in the safe of their home. */
  safe?: number;
  intel?: IntelMarker[];
  /** The daily paper's issue: with the first snapshot, and when a new one comes out. */
  issue?: DailyIssue;
  /** How far the city is with its goal of the day, when it changes. */
  city?: CityState;
}

export interface Snapshot {
  t: 'snap';
  /** The server's simulation time (s) and the hour. */
  time: number;
  hour: number;
  day: number;
  /** The last step of this player's commands the server has played. */
  ack: number;
  /**
   * How early their steps of commands were at worst since the last snapshot, in steps (1:
   * the next one had come when its step did; 0 or less: late). The browser keeps its pace
   * by it (`net/Pacing.ts`). Absent while their steps are not tied to the world's.
   */
  lead?: number;
  /** Cars and people that moved or changed since the last snapshot (the rest stand as they were). */
  v: VehicleRow[];
  vNew: VehicleNew[];
  /** Ids out of reach or gone from the world: forget them. */
  vGone: number[];
  /** Cars whose dents or parts changed since this player was last told (absent: none did). */
  dents?: DentRow[];
  n: NpcRow[];
  nNew: NpcNew[];
  nGone: number[];
  p: PlayerRow[];
  /** What the other players are, for those of `p` whose changed (absent: none). */
  who?: WhoRow[];
  k: PickupRow[];
  /** Shots fired near this player since they were last told, and where shots burst (absent: none). */
  shots?: ShotRow[];
  /** The ice on the roads, whole, when it changed since the last told (`[]`: none left). */
  ice?: IceRow[];
  bursts?: BurstRow[];
  me: Me;
  /** Sounds to play, and things that happened: explosions [x, y, radius], floating text [text, x, y, colour, size]. */
  cues: Cue[];
  /** Blasts: [x, y, radius, the level it went off on]. */
  booms: [number, number, number, number][];
  pops: [string, number, number, string, number][];
}
