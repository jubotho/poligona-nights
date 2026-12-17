import { TEXT } from '../data/text';
import type { EventBus, GameEvents } from '../core/EventBus';
import { QUESTS } from '../data/quests';
import type { Action } from '../data/actions';
import type { QuestDef, QuestStepDef, QuestStepType, StoryQuestDef } from '../data/quests';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';

const PX_PER_M = 14;

export interface TaggedState {
  exists: boolean;
  alive: boolean;
  x: number;
  y: number;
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
  /** Player body: on foot or the vehicle being driven. Speed in px/s; `look`: the way the player looks (radians). */
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string; look?: number };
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
  /** Extra hint shown under the objective (e.g. "Lose the cops first"). */
  hint: string;
  /**
   * In a browser of the shared world: where the game server says this step's marker is and
   * what its place is called. The browser holds only the map round its player, so it never
   * works out a place by its name itself.
   */
  told?: { marker: QuestMarker | null; place: string };
}

interface StepCtx {
  host: QuestHost;
  q: ActiveQuest;
  step: QuestStepDef;
}

type EventHook = { [K in keyof GameEvents]?: (ctx: StepCtx, e: GameEvents[K]) => void };

interface StepHandler {
  /** Polled every fixed step; true = objective met. */
  check(ctx: StepCtx, dt: number): boolean;
  marker(ctx: StepCtx): QuestMarker | null;
  events?: EventHook;
}

const near = (ctx: StepCtx, x: number, y: number, radiusM: number): boolean => {
  const p = ctx.host.questPlayer();
  return Math.hypot(p.x - x, p.y - y) <= radiusM * PX_PER_M;
};
/** Seconds a step that holds the player still lasts when its data gives none. */
const HOLD: Partial<Record<QuestStepType, number>> = { WAIT_AT: 5, LOOK_AT: 1.5 };
const holdFor = (step: QuestStepDef): number => step.seconds ?? HOLD[step.type] ?? 0;
/** How far off the way to a place the player may look and still be looking at it (radians). */
const LOOK_CONE = 0.45;
const tooHot = (ctx: StepCtx): boolean => ctx.step.maxWanted !== undefined && ctx.host.wantedLevel() > ctx.step.maxWanted;
const placeMarker = (ctx: StepCtx): QuestMarker | null => {
  if (!ctx.step.at) return null;
  const a = ctx.host.resolveAnchor(ctx.step.at);
  return { x: a.x, y: a.y, radius: (ctx.step.radius ?? 6) * PX_PER_M, kind: 'place' };
};
/** The ring to search: round `at`, as wide as the step's radius (25 m without one). */
const searchMarker = (ctx: StepCtx): QuestMarker | null => {
  const m = placeMarker(ctx);
  return m && { ...m, radius: (ctx.step.radius ?? 25) * PX_PER_M };
};

/**
 * STEP TYPE REGISTRY — the behaviour of each objective kind. Quests in
 * `data/quests.ts` only reference these by name.
 */
export const STEP_HANDLERS: Record<QuestStepType, StepHandler> = {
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
      if (!inSpot(out ? host.tagged(step.tag!) : { exists: true, alive: true, x: p.x, y: p.y })) {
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
};

/**
 * EventBus-driven state machine that chains mission steps. It runs the story missions
 * it is given and jobs offered to it while the game runs (`offer`): any `QuestDef`.
 */
export class QuestSystem {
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
        if (e.vehicle.tag && this.protects(e.vehicle.tag) && !this.host.tagged(e.vehicle.tag).alive) this.fail(TEXT.mission.carLost);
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
    return this.active && step ? { host: this.host, q: this.active, step } : null;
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
      stepTime: 0, done: false, hint: '',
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
    if (q.warn > 0) {
      q.warn -= dt;
      q.hint = q.warnText;
    }
    if (q.done || STEP_HANDLERS[ctx.step.type].check(ctx, dt)) this.advance();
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
    const own = (): QuestMarker | null => STEP_HANDLERS[ctx.step.type].marker(ctx);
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
