import { TEXT } from '../data/text';
import type { EventBus, GameEvents, PhotoCamera } from '../core/EventBus';
import { QUESTS, QUEST_TUNING } from '../data/quests';
import type { Action } from '../data/actions';
import type { QuestDef, QuestStepDef, QuestStepType, StepOf, StoryQuestDef, VehicleClass } from '../data/quests';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';

/**
 * The story missions this map can play: those whose `needs` are all on it (a mission at the
 * airport is played only on the city's map). `locate` is the map's (`WorldMap.locate`).
 */
export function storyOn(locate: (spec: AnchorSpec) => unknown, quests: StoryQuestDef[] = QUESTS): StoryQuestDef[] {
  return quests.filter((q) => (q.needs ?? []).every((spec) => locate(spec) !== null));
}

const PX_PER_M = 14;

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
   * `height`: metres above the ground (flying).
   */
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string; vehicleClass?: VehicleClass | ''; inVehicle?: boolean; look?: number; height?: number };
  /** Whether (x, y) is in a picture taken from `camera`, from at most `reach` metres (`PHOTO_OF`). */
  inPicture(camera: PhotoCamera, x: number, y: number, reach: number): boolean;
  wantedLevel(): number;
  /** State of the first entity of this player's carrying `tag` (vehicle, NPC or pickup). */
  tagged(tag: string): TaggedState;
  /** Tags of NPCs riding in the vehicle the player is driving. */
  passengerTags(): string[];
  /** Mark the vehicle the player is driving as the mission vehicle `tag`. */
  claimPlayerVehicle(tag: string): void;
  questEnded(quest: QuestDef, result: 'completed' | 'failed', reward: number, reason: string): void;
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
  /** VISIT_ALL: the stops come to so far (their indices). */
  visited: number[];
  /** FOLLOW / RACE: the other car has set off. */
  started: boolean;
  /** `maxKmh`: seconds over the limit in this stretch, and the strikes so far. */
  over: number;
  strikes: number;
  /** Extra hint shown under the objective (e.g. "Lose the cops first"). */
  hint: string;
  /**
   * In a browser of the shared world: where the game server says this step's marker is and
   * what its place is called. The browser holds only the map round its player, so it never
   * works out a place by its name itself.
   */
  told?: { marker: QuestMarker | null; place: string };
}

/** What a handler sees: `step` is one of its own kind (of any kind, in what they share). */
interface StepCtx<S extends QuestStepDef = QuestStepDef> {
  host: QuestHost;
  q: ActiveQuest;
  step: S;
  /** Ends the quest as failed (a car lost from sight, a race lost). */
  fail(reason: string): void;
}

type EventHook<K extends QuestStepType> = { [E in keyof GameEvents]?: (ctx: StepCtx<StepOf<K>>, e: GameEvents[E]) => void };

/** What the machine asks of the current step. */
interface StepPolled<K extends QuestStepType = QuestStepType> {
  /** Polled every fixed step; true = objective met. */
  check(ctx: StepCtx<StepOf<K>>, dt: number): boolean;
  marker(ctx: StepCtx<StepOf<K>>): QuestMarker | null;
}
interface StepHandler<K extends QuestStepType> extends StepPolled<K> {
  events?: EventHook<K>;
}

const near = (ctx: StepCtx, x: number, y: number, radiusM: number): boolean => {
  const p = ctx.host.questPlayer();
  return Math.hypot(p.x - x, p.y - y) <= radiusM * PX_PER_M;
};
/** Seconds a step that holds the player still lasts when its data gives none (FOLLOW: lost from sight; RACE: the count). */
const HOLD: Partial<Record<QuestStepType, number>> = { WAIT_AT: 5, LOOK_AT: 1.5, FOLLOW: QUEST_TUNING.follow.lose, RACE: QUEST_TUNING.race.count };
const holdFor = (step: QuestStepDef): number => step.seconds ?? HOLD[step.type] ?? 0;
/** How far off the way to a place the player may look and still be looking at it (radians). */
const LOOK_CONE = 0.45;
const tooHot = (ctx: StepCtx): boolean => ctx.step.maxWanted !== undefined && ctx.host.wantedLevel() > ctx.step.maxWanted;
const placeMarker = (ctx: StepCtx): QuestMarker | null => {
  if (!ctx.step.at) return null;
  const a = ctx.host.resolveAnchor(ctx.step.at);
  return { x: a.x, y: a.y, radius: (ctx.step.radius ?? 6) * PX_PER_M, kind: 'place' };
};
/** Why it does not count yet, by the step's conditions (on foot, driving one of `by`): '' when it does. */
const unmet = (ctx: StepCtx): string => {
  const { step } = ctx;
  const p = ctx.host.questPlayer();
  if (step.onFoot && p.inVehicle) return TEXT.mission.hints.onFoot;
  if (step.by && !step.by.includes((p.vehicleClass || '') as VehicleClass)) return TEXT.mission.hints.by(step.by.map((c) => TEXT.mission.vehicles[c]));
  const h = p.height ?? 0;
  if (step.above !== undefined && h < step.above) return TEXT.mission.hints.above(step.above);
  if (step.below !== undefined && h > step.below) return TEXT.mission.hints.below(step.below);
  return '';
};
const vehicleMarker = (s: TaggedState): QuestMarker | null => (s.exists && s.alive ? { x: s.x, y: s.y, radius: 0, kind: 'vehicle' } : null);
const between = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y) / PX_PER_M;
/**
 * FOLLOW / RACE: the car has a driver of its own, who waits at the wheel till the step sends it
 * off (a race's rival lines up meanwhile: it turns to face its way, as at a start). False while
 * it is only getting in, or when a player took it (that fails the job: it was someone else's).
 */
const manned = (ctx: StepCtx<StepOf<'FOLLOW' | 'RACE'>>, car: TaggedState): boolean => {
  const { step, host } = ctx;
  if (car.byPlayer) {
    ctx.fail(TEXT.mission.tookCar);
    return false;
  }
  if (car.errand) return true;
  host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace, wait: true, lineUp: step.type === 'RACE' });
  return false;
};
/** VISIT_ALL: the stops still to come to, with where they are. */
const stopsLeft = (ctx: StepCtx): { i: number; x: number; y: number }[] =>
  (ctx.step.stops ?? []).flatMap((spec, i) => (ctx.q.visited.includes(i) ? [] : [{ i, ...ctx.host.resolveAnchor(spec) }]));
/** The ring to search: round `at`, as wide as the step's radius (25 m without one). */
const searchMarker = (ctx: StepCtx): QuestMarker | null => {
  const m = placeMarker(ctx);
  return m && { ...m, radius: (ctx.step.radius ?? 25) * PX_PER_M };
};

/**
 * STEP TYPE REGISTRY — the behaviour of each objective kind. Quests in
 * `data/quests.ts` only reference these by name. Each sees steps of its own kind. The checks
 * for a target the types require stay: written jobs are JSON, which the compiler never sees.
 */
export const STEP_HANDLERS: { [K in QuestStepType]: StepHandler<K> } = {
  GO_TO_LOCATION: {
    check(ctx) {
      const { step, host } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      if (!near(ctx, a.x, a.y, step.radius ?? 6)) return false;
      if (step.inVehicle && host.questPlayer().vehicleTag !== step.inVehicle) {
        ctx.q.hint = TEXT.mission.hints.rightCar;
        return false;
      }
      if (tooHot(ctx)) {
        ctx.q.hint = TEXT.mission.hints.loseCops;
        return false;
      }
      return true;
    },
    marker: placeMarker,
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.done = true;
      },
    },
  },
  TALK_TO_NPC: {
    check(ctx) {
      // nothing to talk about once the contact is gone
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      return !s.exists || !s.alive;
    },
    marker(ctx) {
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      return s.exists ? { x: s.x, y: s.y, radius: 0, kind: 'person' } : null;
    },
    events: {
      DIALOG_ENDED(ctx, e) {
        if (e.dialog === ctx.step.dialog) ctx.q.done = true;
      },
    },
  },
  STEAL_VEHICLE: {
    check(ctx) {
      const { step, host } = ctx;
      const p = host.questPlayer();
      if (step.tag && p.vehicleTag === step.tag) return true;
      if (step.vehicleType && p.vehicleType === step.vehicleType) {
        // already behind the wheel of the right kind of car
        if (step.tag) host.claimPlayerVehicle(step.tag);
        return true;
      }
      return false;
    },
    marker(ctx) {
      if (ctx.step.search) return searchMarker(ctx);
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      if (s.exists && s.alive) return { x: s.x, y: s.y, radius: 0, kind: 'vehicle' };
      return placeMarker(ctx);
    },
    events: {
      VEHICLE_ENTERED(ctx, e) {
        const { step } = ctx;
        const v = e.vehicle;
        if (step.tag && v.tag === step.tag) ctx.q.done = true;
        else if (step.vehicleType && v.def.id === step.vehicleType) {
          // any vehicle of the right kind will do: it becomes "the" mission vehicle (this player's)
          v.persistent = true;
          if (step.tag) {
            v.tag = step.tag;
            ctx.host.claimPlayerVehicle(step.tag);
          }
          ctx.q.done = true;
        }
      },
    },
  },
  LOSE_WANTED_LEVEL: {
    check(ctx) {
      return ctx.host.wantedLevel() === 0;
    },
    marker: () => null,
    events: {
      WANTED_CHANGED(ctx, e) {
        if (e.level === 0) ctx.q.done = true;
      },
    },
  },
  DELIVER_VEHICLE: {
    check(ctx) {
      const { step, host } = ctx;
      if (!step.at) return true;
      const p = host.questPlayer();
      const a = host.resolveAnchor(step.at);
      const inSpot = (o: TaggedState): boolean => o.exists && o.alive && Math.hypot(o.x - a.x, o.y - a.y) <= (step.radius ?? 7) * PX_PER_M;
      // Out of the car, it still counts once the car stands in the spot: getting out there is
      // what "drop him off" means to a player (the passenger climbs out with you).
      const out = !!step.tag && p.vehicleTag !== step.tag;
      // a car burning in the spot is there: nobody waits for it to stop (it would go up first)
      const car = step.tag ? host.tagged(step.tag) : null;
      if (car?.burning && inSpot(car)) return true;
      if (!inSpot(out ? car! : { exists: true, alive: true, x: p.x, y: p.y })) {
        if (out) ctx.q.hint = TEXT.mission.hints.bringCar;
        return false;
      }
      // on board, or walked there: standing in the spot too (a riding passenger is where the car is)
      if (step.withNpc && !(host.passengerTags().includes(step.withNpc) || inSpot(host.tagged(step.withNpc)))) {
        ctx.q.hint = TEXT.mission.hints.passenger;
        return false;
      }
      if (tooHot(ctx)) {
        ctx.q.hint = TEXT.mission.hints.loseCops;
        return false;
      }
      if (!out && p.speed > 4 * PX_PER_M) {
        ctx.q.hint = TEXT.mission.hints.stop;
        return false;
      }
      return true;
    },
    marker(ctx) {
      // out of the car? point back at it
      const { step, host } = ctx;
      if (step.tag && host.questPlayer().vehicleTag !== step.tag) {
        const s = host.tagged(step.tag);
        if (s.exists && s.alive) return { x: s.x, y: s.y, radius: 0, kind: 'vehicle' };
      }
      return placeMarker(ctx);
    },
  },
  FIND_ITEM: {
    // somewhere round `at`: the ring shows where to look, not where it lies
    check: () => false,
    marker: searchMarker,
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.done = true;
      },
    },
  },
  WAIT_AT: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      if (!near(ctx, a.x, a.y, step.radius ?? 8)) {
        q.timer = holdFor(step);
        return false;
      }
      if (host.questPlayer().speed > 4 * PX_PER_M) {
        q.hint = TEXT.mission.hints.stop;
        q.timer = holdFor(step);
        return false;
      }
      q.hint = TEXT.mission.hints.stay;
      q.timer -= dt;
      return q.timer <= 0;
    },
    marker: placeMarker,
  },
  LOOK_AT: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      const p = host.questPlayer();
      if (!near(ctx, a.x, a.y, step.radius ?? 30)) {
        q.timer = holdFor(step);
        return false;
      }
      const off = Math.atan2(a.y - p.y, a.x - p.x) - (p.look ?? Math.atan2(a.y - p.y, a.x - p.x));
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > LOOK_CONE) {
        q.hint = TEXT.mission.hints.look;
        q.timer = holdFor(step);
        return false;
      }
      q.timer -= dt;
      return q.timer <= 0;
    },
    marker: placeMarker,
  },
  SURVIVE_TIMER: {
    check(ctx, dt) {
      ctx.q.timer -= dt;
      if (ctx.q.timer <= 0) return true;
      return !!ctx.step.orWantedCleared && ctx.q.stepTime > 3 && ctx.host.wantedLevel() === 0;
    },
    marker: () => null,
  },
  PHOTO_OF: {
    // done by the picture itself
    check: (ctx) => !ctx.step.at,
    marker: (ctx) => {
      const m = placeMarker(ctx);
      return m && { ...m, radius: QUEST_TUNING.photo.mark * PX_PER_M };
    },
    events: {
      PHOTO_TAKEN(ctx, e) {
        const { step, host, q } = ctx;
        if (!step.at) return;
        const a = host.resolveAnchor(step.at);
        if (host.inPicture(e.camera, a.x, a.y, step.radius ?? QUEST_TUNING.photo.reach)) {
          const why = unmet(ctx);
          if (!why) q.done = true;
          else {
            q.warn = 2.5;
            q.warnText = why;
          }
        } else {
          q.warn = 2.5;
          q.warnText = TEXT.mission.hints.notInPicture;
        }
      },
    },
  },
  VISIT_ALL: {
    check(ctx) {
      const { step, q } = ctx;
      const all = step.stops?.length ?? 0;
      for (const s of stopsLeft(ctx)) {
        if (!near(ctx, s.x, s.y, step.radius ?? 8)) continue;
        const why = unmet(ctx);
        if (why) q.hint = why;
        else q.visited.push(s.i);
      }
      if (!q.hint) q.hint = TEXT.mission.hints.visited(q.visited.length, all);
      return q.visited.length >= all;
    },
    marker(ctx) {
      // the nearest of those still to come to
      const p = ctx.host.questPlayer();
      let best: QuestMarker | null = null,
        d = Infinity;
      for (const s of stopsLeft(ctx)) {
        const e = Math.hypot(s.x - p.x, s.y - p.y);
        if (e < d) {
          d = e;
          best = { x: s.x, y: s.y, radius: (ctx.step.radius ?? 8) * PX_PER_M, kind: 'place' };
        }
      }
      return best;
    },
  },
  FOLLOW: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.follow;
      const car = host.tagged(step.tag ?? '');
      if (!step.at || !car.exists || !car.alive) {
        ctx.fail(TEXT.mission.lostCar);
        return false;
      }
      if (!manned(ctx, car)) return false;
      const p = host.questPlayer();
      const d = between(p, car);
      if (!q.started) {
        // it waits for the player to come near in a car (or on foot, when the step is), then sets off
        q.hint = TEXT.mission.hints.reachCar;
        if (d > T.start || !(p.vehicleClass || step.onFoot)) return false;
        host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace });
        q.started = true;
        q.timer = holdFor(step);
        return false;
      }
      const radius = step.radius ?? T.radius;
      if (d > radius) {
        q.hint = TEXT.mission.hints.keepUp;
        q.timer -= dt;
        if (q.timer <= 0) ctx.fail(TEXT.mission.lostCar);
        return false;
      }
      q.timer = holdFor(step);
      // there, and the player with it
      return between(car, host.resolveAnchor(step.at)) <= QUEST_TUNING.race.arrived;
    },
    marker: (ctx) => vehicleMarker(ctx.host.tagged(ctx.step.tag ?? '')),
  },
  RACE: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.race;
      if (!step.at) return true;
      const rival = host.tagged(step.tag ?? '');
      const p = host.questPlayer();
      const goal = host.resolveAnchor(step.at);
      if (rival.exists && rival.alive && !manned(ctx, rival)) return false;
      if (!q.started) {
        if (!rival.exists || !rival.alive) return near(ctx, goal.x, goal.y, step.radius ?? 12);
        // beside the rival, standing, in what the race is for: the count, then it drives off
        if (between(p, rival) > T.start || p.speed > 4 * PX_PER_M || unmet(ctx)) {
          q.hint = unmet(ctx) || TEXT.mission.hints.toStart;
          q.timer = holdFor(step);
          return false;
        }
        q.timer -= dt;
        q.hint = TEXT.mission.hints.count(Math.ceil(q.timer));
        if (q.timer > 0) return false;
        host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace });
        q.started = true;
        q.warn = 1.5;
        q.warnText = TEXT.mission.hints.go;
        return false;
      }
      if (near(ctx, goal.x, goal.y, step.radius ?? 12) && !unmet(ctx)) return true;
      if (rival.exists && rival.alive && between(rival, goal) <= T.arrived) ctx.fail(TEXT.mission.lostRace);
      return false;
    },
    marker(ctx) {
      // the rival until the start, then the finish
      return ctx.q.started ? placeMarker(ctx) : (vehicleMarker(ctx.host.tagged(ctx.step.tag ?? '')) ?? placeMarker(ctx));
    },
  },
  WRECK_VEHICLE: {
    check(ctx) {
      const { step, host, q } = ctx;
      const v = host.tagged(step.tag ?? '');
      // gone, burnt out, or put out with nothing left to burn
      if (!v.exists || !v.alive || (v.spent && !v.burning)) return true;
      // still in it: out, before it goes up
      if (step.tag && host.questPlayer().vehicleTag === step.tag) q.hint = TEXT.mission.hints.getOut;
      return false;
    },
    marker(ctx) {
      const v = ctx.host.tagged(ctx.step.tag ?? '');
      return v.exists ? { x: v.x, y: v.y, radius: 0, kind: 'vehicle' } : null;
    },
  },
};

/** The handler of a step of any kind. Give it only a step of that `type`: the compiler cannot tie the two. */
const polled = (type: QuestStepType): StepPolled => STEP_HANDLERS[type];

/** How warm the player is getting to a hidden place, and the newest clue told. */
function heat(ctx: StepCtx): string {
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
const revealed = (ctx: StepCtx): boolean => ctx.q.stepTime >= ((ctx.step.clues?.length ?? 0) + 1) * QUEST_TUNING.hidden.clueEvery;

/**
 * EventBus-driven state machine that chains mission steps. It runs the story missions
 * it is given and jobs offered to it while the game runs (`offer`): any `QuestDef`.
 */
export class QuestSystem {
  /** A step's own way to fail the quest (`StepCtx.fail`), made once. */
  private readonly failed = (reason: string): void => this.fail(reason);
  active: ActiveQuest | null = null;
  /** Story missions done (jobs are not kept: each one is made up once). */
  completed = new Set<string>();
  private bonus = new Map<string, number>();
  /** Jobs on offer right now (someone on the street asked), by id. */
  private jobs = new Map<string, QuestDef>();
  private unsub: (() => void)[] = [];

  constructor(
    private readonly host: QuestHost,
    private readonly quests: StoryQuestDef[] = QUESTS,
  ) {
    const bus = host.bus;
    // route every event a step handler cares about to the current step
    const routed = new Set<keyof GameEvents>();
    for (const h of Object.values(STEP_HANDLERS)) for (const k of Object.keys(h.events ?? {})) routed.add(k as keyof GameEvents);
    for (const type of routed) {
      this.unsub.push(
        bus.on(type, (e) => {
          const ctx = this.ctx();
          if (!ctx) return;
          const hook = STEP_HANDLERS[ctx.step.type].events?.[type] as ((c: StepCtx, ev: unknown) => void) | undefined;
          hook?.(ctx, e);
        }),
      );
    }
    // failure conditions
    this.unsub.push(bus.on('PLAYER_DIED', () => this.fail(TEXT.mission.hospital)));
    this.unsub.push(bus.on('PLAYER_BUSTED', () => this.fail(TEXT.mission.arrested)));
    this.unsub.push(
      bus.on('VEHICLE_DESTROYED', (e) => {
        // the world's event: only this player's own car of that tag counts (another's may share the tag)
        if (e.vehicle.tag && this.protects(e.vehicle.tag) && !this.host.tagged(e.vehicle.tag).alive) this.fail(e.vehicle.def.plane ? TEXT.mission.planeLost : TEXT.mission.carLost);
      }),
    );
    this.unsub.push(bus.on('VEHICLE_HIT', (e) => this.knocked(e.vehicle.driver === 'player', e.speed)));
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
  }

  /** A knock of a car: counts against a fragile load when it is the player's and hard enough. */
  private knocked(player: boolean, speed: number): void {
    const q = this.active;
    const f = q?.def.fragile;
    if (!q || !f || !player || speed < f.speed) return;
    q.knocks++;
    if (q.knocks > f.knocks) {
      this.fail(TEXT.mission.broken);
      return;
    }
    q.warn = 2.5;
    q.warnText = TEXT.mission.hints.careful(f.knocks - q.knocks);
  }

  private protects(tag: string): boolean {
    return !!this.active && (this.step()?.protect ?? []).includes(tag);
  }
  step(): QuestStepDef | null {
    return this.active ? (this.active.def.steps[this.active.index] ?? null) : null;
  }
  private ctx(): StepCtx | null {
    const step = this.step();
    return this.active && step ? { host: this.host, q: this.active, step, fail: this.failed } : null;
  }

  byId(id: string): QuestDef | undefined {
    return this.story(id) ?? this.jobs.get(id);
  }
  story(id: string): StoryQuestDef | undefined {
    return this.quests.find((q) => q.id === id);
  }
  /** A job someone offers: it can be started by id until it is withdrawn or ends. */
  offer(def: QuestDef): void {
    if (!this.story(def.id)) this.jobs.set(def.id, def);
  }
  withdraw(id: string): void {
    if (this.active?.def.id !== id) this.jobs.delete(id);
  }
  /** The story missions this player can play, in their order (on this map: `storyOn`). */
  get stories(): readonly StoryQuestDef[] {
    return this.quests;
  }
  /** Unlocked (prerequisites done) and not running. Completed quests can be replayed. */
  isAvailable(id: string): boolean {
    if (this.active) return false;
    const story = this.story(id);
    return story ? story.requires.every((r) => this.completed.has(r)) : this.jobs.has(id);
  }
  /** The next story mission that has not been completed yet. */
  nextStoryQuest(): StoryQuestDef | null {
    return this.quests.find((q) => !this.completed.has(q.id) && q.requires.every((r) => this.completed.has(r))) ?? null;
  }

  /** Payout multiplier negotiated in the offer dialog. */
  setBonus(id: string, mult: number): void {
    this.bonus.set(id, (this.bonus.get(id) ?? 1) * mult);
  }
  getBonus(id: string): number {
    return this.bonus.get(id) ?? 1;
  }
  resetBonus(id: string): void {
    this.bonus.delete(id);
  }

  start(id: string): boolean {
    const def = this.byId(id);
    if (!def || !this.isAvailable(id)) return false;
    this.active = {
      def, index: 0, timer: 0, left: def.limit ?? Infinity, legLeft: Infinity, knocks: 0, warn: 0, warnText: '',
      stepTime: 0, done: false, hint: '', visited: [], started: false, over: 0, strikes: 0,
    };
    this.host.bus.emit('QUEST_STARTED', { quest: id });
    this.enterStep();
    return true;
  }

  private enterStep(): void {
    const q = this.active!;
    const step = q.def.steps[q.index];
    if (!step) {
      this.complete();
      return;
    }
    q.done = false;
    q.hint = '';
    q.stepTime = 0;
    q.visited = [];
    q.started = false;
    q.over = 0;
    q.strikes = 0;
    // a warning of the step before (not in the picture, too fast) is not this one's
    q.warn = 0;
    q.timer = holdFor(step);
    q.legLeft = step.within ?? Infinity;
    for (const a of step.onStart ?? []) this.host.runAction(a);
  }

  update(dt: number): void {
    const q = this.active;
    if (!q) return;
    const ctx = this.ctx();
    if (!ctx) return;
    q.stepTime += dt;
    q.hint = '';
    q.left -= dt;
    q.legLeft -= dt;
    if (q.left <= 0 || q.legLeft <= 0) {
      this.fail(TEXT.mission.tooLate);
      return;
    }
    if (q.warn > 0) q.warn -= dt;
    if (ctx.step.maxKmh !== undefined && this.speeding(ctx, dt)) return;
    const met = q.done || polled(ctx.step.type).check(ctx, dt);
    if (this.active !== q) return; // the step failed it
    if (met) {
      // there, but not as asked (on foot, in a van…): it counts once they are
      const why = unmet(ctx);
      if (!why) {
        this.advance();
        return;
      }
      q.hint = why;
    } else if (ctx.step.hidden && !q.hint) {
      // in a car on a riddle for walkers: only that, wherever they are (it must not say it is here)
      q.hint = unmet(ctx) || heat(ctx);
    }
    // a warning (too fast, a knock, not in the picture, go!) is told over what the step says
    if (q.warn > 0) q.hint = q.warnText;
  }

  /** `maxKmh`: a strike for each stretch over the limit, a warning, and one too many fails it. True when it failed. */
  private speeding(ctx: StepCtx, dt: number): boolean {
    const q = ctx.q;
    const T = QUEST_TUNING.speeding;
    const kmh = (this.host.questPlayer().speed / PX_PER_M) * 3.6;
    // with someone to carry, it counts once they are aboard
    const aboard = !ctx.step.withNpc || this.host.passengerTags().includes(ctx.step.withNpc);
    if (kmh <= ctx.step.maxKmh! || !aboard) {
      q.over = 0;
      return false;
    }
    q.over += dt;
    if (q.over < T.strike) return false;
    q.over = 0;
    q.strikes++;
    if (q.strikes > T.strikes) {
      this.fail(TEXT.mission.tooFast);
      return true;
    }
    q.warn = 2.5;
    q.warnText = TEXT.mission.hints.slowDown(ctx.step.maxKmh!, T.strikes - q.strikes + 1);
    return false;
  }

  private advance(): void {
    const q = this.active;
    if (!q) return;
    const step = q.def.steps[q.index]!;
    for (const a of step.onDone ?? []) this.host.runAction(a);
    // an action may have failed / ended the quest
    if (this.active !== q) return;
    this.host.bus.emit('QUEST_STEP_DONE', { quest: q.def.id, step: q.index });
    q.index++;
    this.enterStep();
  }

  private complete(): void {
    const q = this.active;
    if (!q) return;
    const reward = Math.round(q.def.reward * this.getBonus(q.def.id));
    this.active = null;
    if (this.story(q.def.id)) this.completed.add(q.def.id);
    this.jobs.delete(q.def.id);
    this.bonus.delete(q.def.id);
    this.host.questEnded(q.def, 'completed', reward, '');
    this.host.bus.emit('QUEST_COMPLETED', { quest: q.def.id, reward });
  }

  fail(reason: string): void {
    const q = this.active;
    if (!q) return;
    this.active = null;
    this.jobs.delete(q.def.id);
    this.bonus.delete(q.def.id);
    this.host.questEnded(q.def, 'failed', 0, reason);
    this.host.bus.emit('QUEST_FAILED', { quest: q.def.id, reason });
  }

  /** Dialog to run when the player talks to the NPC carrying `tag`, if that is the objective. */
  dialogFor(tag: string): string | null {
    const step = this.step();
    return step && step.type === 'TALK_TO_NPC' && step.tag === tag && step.dialog ? step.dialog : null;
  }

  marker(): QuestMarker | null {
    const ctx = this.ctx();
    if (!ctx) return null;
    const own = (): QuestMarker | null => (ctx.step.hidden && !revealed(ctx) ? null : polled(ctx.step.type).marker(ctx));
    const told = ctx.q.told;
    if (!told) return own();
    if (!told.marker || told.marker.kind === 'place') return told.marker;
    // someone or something that moves: where this browser draws it, while it is near enough to be drawn
    const seen = own();
    return seen && seen.kind !== 'place' ? seen : told.marker;
  }

  /** What the current step's place is called (what `{place}` in its text stands for). */
  placeLabel(): string {
    const ctx = this.ctx();
    if (!ctx) return '';
    return ctx.q.told ? ctx.q.told.place : ctx.step.at ? this.host.resolveAnchor(ctx.step.at).label : '';
  }

  /** HUD objective line with placeholders filled in. */
  objectiveText(): string {
    const ctx = this.ctx();
    if (!ctx) return '';
    const { step, q } = ctx;
    let text = step.text;
    if (text.includes('{place}')) text = text.replace('{place}', this.placeLabel());
    if (text.includes('{time}')) {
      // the step's time of its own, else its countdown, else what is left of the quest's
      const left = q.legLeft !== Infinity ? q.legLeft : step.seconds !== undefined || q.left === Infinity ? q.timer : q.left;
      const s = Math.max(0, Math.ceil(left));
      text = text.replace('{time}', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    }
    return text;
  }

  /** Every tag a quest's actions may have put into the world (for clean-up). */
  static tagsOf(def: QuestDef): string[] {
    const tags = new Set<string>();
    for (const step of def.steps) {
      if (step.tag) for (const t of step.tag.split(',')) tags.add(t);
      if (step.withNpc) tags.add(step.withNpc);
      for (const a of [...(step.onStart ?? []), ...(step.onDone ?? [])]) if ('tag' in a) tags.add(a.tag);
    }
    return [...tags];
  }
}
