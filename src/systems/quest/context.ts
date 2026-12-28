import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import type { EventBus, GameEvents, PhotoCamera } from '../../core/EventBus';
import type { Action } from '../../data/actions';
import type { QuestDef, QuestStepDef, QuestStepType, StepOf, VehicleClass } from '../../data/quests';
import type { AnchorSpec, ResolvedAnchor } from '../../world/WorldMap';

export const PX_PER_M = 14;

export interface TaggedState {
  exists: boolean;
  alive: boolean;
  x: number;
  y: number;
  /** A car a player drives or sits in (taken from the job: a car to follow or to race is someone else's). */
  byPlayer?: boolean;
  /** A car driven by its own driver on a quest's errand (`drive`). */
  errand?: boolean;
  /** A car on fire, and one with nothing left to burn (put out by water: it never goes up). */
  burning?: boolean;
  spent?: boolean;
  /** A car on the truck this player drives: the crane still has it, or it stands on the bed. */
  carried?: 'lifting' | 'aboard';
  /** Someone riding in what this player drives. */
  aboard?: boolean;
}

/**
 * Everything the quest machine needs from the world, for the player whose quests these
 * are (`StoryHost`, one per `Slot`); unit tests use a fake. `bus` is that player's: their
 * own events and the world's. Quests never reach into other systems directly.
 */
export interface QuestHost {
  bus: EventBus<GameEvents>;
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor;
  runAction(action: Action): void;
  /**
   * Player body: on foot or the vehicle being driven. Speed in px/s; `look`: the way the player
   * looks (radians); `vehicleClass`: what they drive ('' on foot or riding); `inVehicle`: in one, driving or not;
   * `height`: metres above the ground (flying); `siren`: that of what they drive is on.
   */
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string; vehicleClass?: VehicleClass | ''; inVehicle?: boolean; look?: number; height?: number; siren?: boolean };
  /** Whether (x, y) is in a picture taken from `camera`, from at most `reach` metres (`PHOTO_OF`). */
  inPicture(camera: PhotoCamera, x: number, y: number, reach: number): boolean;
  /** Whether the water of what the player drives falls on (x, y), a place of radius `r` (px). */
  sprays(x: number, y: number, r: number): boolean;
  wantedLevel(): number;
  /** State of the first entity of this player's carrying `tag` (vehicle, NPC or pickup). */
  tagged(tag: string): TaggedState;
  /** Everything and everyone of this player's carrying `tag` that is still there (pickups to gather, people at a stop: several share one tag). */
  everyTagged(tag: string): TaggedState[];
  /** Whether this player's save remembers `key` (`QuestDef.recalls`). */
  remembers(key: string): boolean;
  /** This player's save keeps how the quest `id` ended ('': the plain way). */
  remember(id: string, ending: string): void;
  /** Tags of NPCs riding in the vehicle the player is driving. */
  passengerTags(): string[];
  /** Mark the vehicle the player is driving as the mission vehicle `tag`. */
  claimPlayerVehicle(tag: string): void;
  /** `said`: the giver's last words (the quest's `completeText` or `failText`, or those of the ending reached). */
  questEnded(quest: QuestDef, result: 'completed' | 'failed', reward: number, reason: string, said: string): void;
}

export interface QuestMarker {
  x: number;
  y: number;
  /** Arrival radius in px (0 for moving targets). */
  radius: number;
  kind: 'place' | 'vehicle' | 'person';
}

export interface ActiveQuest {
  def: QuestDef;
  index: number;
  /** Countdown for SURVIVE_TIMER, WAIT_AT and LOOK_AT. */
  timer: number;
  /** Seconds left of the quest's `limit` (Infinity without one). */
  left: number;
  /** Seconds left of the current step's `within` (Infinity without one). */
  legLeft: number;
  /** Knocks taken while carrying something fragile. */
  knocks: number;
  /** A warning shown under the objective for `warn` more seconds. */
  warn: number;
  warnText: string;
  /** Seconds spent in the current step. */
  stepTime: number;
  /** Set by event hooks; the next update advances the chain. */
  done: boolean;
  /** VISIT_ALL: the stops come to so far (their indices); ASK_ALL: the people asked; COLLECT: one for each thing gathered. */
  visited: number[];
  /** FOLLOW / RACE: the other car has set off; CATCH / SHADOW: the person has; PICK_UP: they are coming. */
  started: boolean;
  /** `maxKmh`: seconds over the limit in this stretch, and the strikes so far. SHADOW: `over` is the seconds too near. */
  over: number;
  strikes: number;
  /** Extra hint shown under the objective (e.g. "Lose the cops first"). */
  hint: string;
  /** What was noted in it so far (`{ do: 'note' }`): what its steps' `if` and its `endings` read. */
  facts: string[];
  /** The current step's rule was broken and forgiven (`orElse`): it has no clock and no limit any more. */
  eased: boolean;
  /** The current step was lost and that was forgiven (`orElse`): it is over, whatever its conditions. */
  lost: boolean;
  /**
   * In a browser of the shared world: where the game server says this step's marker is and
   * what its place is called. The browser holds only the map round its player, so it never
   * works out a place by its name itself.
   */
  told?: { marker: QuestMarker | null; place: string };
}

/** What a handler sees: `step` is one of its own kind (of any kind, in what they share). */
export interface StepCtx<S extends QuestStepDef = QuestStepDef> {
  host: QuestHost;
  q: ActiveQuest;
  step: S;
  /** Ends the quest as failed (someone else's car taken). */
  fail(reason: string): void;
  /**
   * The step is lost (a car lost from sight, a race lost, the one shadowed noticed): what its
   * `orElse` says happens and the step is over (true), or the quest fails.
   */
  lose(reason: string): boolean;
}

type EventHook<K extends QuestStepType> = { [E in keyof GameEvents]?: (ctx: StepCtx<StepOf<K>>, e: GameEvents[E]) => void };

/** What the machine asks of the current step. */
export interface StepPolled<K extends QuestStepType = QuestStepType> {
  /** Polled every fixed step; true = objective met. */
  check(ctx: StepCtx<StepOf<K>>, dt: number): boolean;
  marker(ctx: StepCtx<StepOf<K>>): QuestMarker | null;
  /** The talk the step has for the person tagged `tag`, when it sends the player to talk to them. */
  talk?(ctx: StepCtx<StepOf<K>>, tag: string): string | null;
}
interface StepHandler<K extends QuestStepType> extends StepPolled<K> {
  events?: EventHook<K>;
}
/** A handler for every kind. Each file of this folder holds some of them, `STEP_HANDLERS` joins them. */
export type StepHandlers = { [K in QuestStepType]: StepHandler<K> };

export const near = (ctx: StepCtx, x: number, y: number, radiusM: number): boolean => {
  const p = ctx.host.questPlayer();
  return Math.hypot(p.x - x, p.y - y) <= radiusM * PX_PER_M;
};
/** Seconds a step that holds the player still lasts when its data gives none (FOLLOW: lost from sight; RACE: the count). */
const HOLD: Partial<Record<QuestStepType, number>> = { WAIT_AT: 5, LOOK_AT: 1.5, FOLLOW: QUEST_TUNING.follow.lose, RACE: QUEST_TUNING.race.count, SHADOW: QUEST_TUNING.shadow.lose };
export const holdFor = (step: QuestStepDef): number => step.seconds ?? HOLD[step.type] ?? 0;
export const tooHot = (ctx: StepCtx): boolean => ctx.step.maxWanted !== undefined && ctx.host.wantedLevel() > ctx.step.maxWanted;
export const placeMarker = (ctx: StepCtx): QuestMarker | null => {
  if (!ctx.step.at) return null;
  const a = ctx.host.resolveAnchor(ctx.step.at);
  return { x: a.x, y: a.y, radius: (ctx.step.radius ?? 6) * PX_PER_M, kind: 'place' };
};
/** Whether the player drives the vehicle the step is for (`inVehicle`), when it is for one. */
export const atWheel = (ctx: StepCtx): boolean => ctx.step.inVehicle === undefined || ctx.host.questPlayer().vehicleTag === ctx.step.inVehicle;
/** Why it does not count yet, by the step's conditions (on foot, driving one of `by`, in `inVehicle`, its siren on): '' when it does. */
export const unmet = (ctx: StepCtx): string => {
  const { step } = ctx;
  const p = ctx.host.questPlayer();
  if (step.onFoot && p.inVehicle) return TEXT.mission.hints.onFoot;
  if (step.by && !step.by.includes((p.vehicleClass || '') as VehicleClass)) return TEXT.mission.hints.by(step.by.map((c) => TEXT.mission.vehicles[c]));
  if (!atWheel(ctx)) return TEXT.mission.hints.rightCar;
  if (step.siren && !p.siren) return TEXT.mission.hints.siren;
  const h = p.height ?? 0;
  if (step.above !== undefined && h < step.above) return TEXT.mission.hints.above(step.above);
  if (step.below !== undefined && h > step.below) return TEXT.mission.hints.below(step.below);
  return '';
};
export const between = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y) / PX_PER_M;
/** The ring to search: round `at`, as wide as the step's radius (25 m without one). */
export const searchMarker = (ctx: StepCtx): QuestMarker | null => {
  const m = placeMarker(ctx);
  return m && { ...m, radius: (ctx.step.radius ?? 25) * PX_PER_M };
};

/** How warm the player is getting to a hidden place, and the newest clue told. */
export function heat(ctx: StepCtx): string {
  const { step, q, host } = ctx;
  if (!step.at) return '';
  const words = TEXT.mission.hints.heat;
  const d = between(host.questPlayer(), host.resolveAnchor(step.at));
  const band = QUEST_TUNING.hidden.heat.findIndex((h) => d < h);
  const warm = words[band < 0 ? words.length - 1 : band]!;
  const told = Math.min(step.clues?.length ?? 0, Math.floor(q.stepTime / QUEST_TUNING.hidden.clueEvery));
  const clue = told > 0 ? step.clues![told - 1] : '';
  return clue ? `${warm} · ${clue}` : warm;
}
/** A hidden place is shown once all its clues are told and as long again has passed. */
export const revealed = (ctx: StepCtx): boolean => ctx.q.stepTime >= ((ctx.step.clues?.length ?? 0) + 1) * QUEST_TUNING.hidden.clueEvery;
