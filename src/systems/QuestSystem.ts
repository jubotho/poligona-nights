import type { EventBus, GameEvents } from '../core/EventBus';
import { QUESTS } from '../data/quests';
import type { QuestAction, QuestDef, QuestStepDef, QuestStepType } from '../data/quests';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';

const PX_PER_M = 14;

export interface TaggedState {
  exists: boolean;
  alive: boolean;
  x: number;
  y: number;
  /** NPC has turned on the player. */
  hostile: boolean;
}

/**
 * Everything the quest machine needs from the world. The Game implements it;
 * unit tests use a fake. Quests never reach into other systems directly.
 */
export interface QuestHost {
  bus: EventBus<GameEvents>;
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor;
  runQuestAction(action: QuestAction, quest: QuestDef): void;
  /** Player body: on foot or the vehicle being driven. Speed in px/s. */
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string };
  wantedLevel(): number;
  /** State of the first entity carrying `tag` (vehicle, NPC or pickup). */
  tagged(tag: string): TaggedState;
  /** Living NPCs carrying any of the tags. */
  aliveTargets(tags: string[]): { x: number; y: number }[];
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
  kind: 'place' | 'vehicle' | 'person' | 'target';
}

export interface ActiveQuest {
  def: QuestDef;
  index: number;
  /** Countdown for SURVIVE_TIMER. */
  timer: number;
  /** Seconds spent in the current step. */
  stepTime: number;
  /** Set by event hooks; the next update advances the chain. */
  done: boolean;
  /** Extra hint shown under the objective (e.g. "Lose the cops first"). */
  hint: string;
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
const tooHot = (ctx: StepCtx): boolean => ctx.step.maxWanted !== undefined && ctx.host.wantedLevel() > ctx.step.maxWanted;
const placeMarker = (ctx: StepCtx): QuestMarker | null => {
  if (!ctx.step.at) return null;
  const a = ctx.host.resolveAnchor(ctx.step.at);
  return { x: a.x, y: a.y, radius: (ctx.step.radius ?? 6) * PX_PER_M, kind: 'place' };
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
        ctx.q.hint = 'Bring the right vehicle';
        return false;
      }
      if (tooHot(ctx)) {
        ctx.q.hint = 'Lose the cops first';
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
      // talks are over if the contact is dead or already shooting
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      return !s.exists || !s.alive || s.hostile;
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
          // any vehicle of the right kind will do: it becomes "the" mission vehicle
          if (step.tag) v.tag = step.tag;
          v.persistent = true;
          ctx.q.done = true;
        }
      },
    },
  },
  ELIMINATE_TARGET: {
    check(ctx) {
      return ctx.host.aliveTargets((ctx.step.tag ?? '').split(',')).length === 0;
    },
    marker(ctx) {
      const p = ctx.host.questPlayer();
      let best: QuestMarker | null = null,
        bestD = Infinity;
      for (const t of ctx.host.aliveTargets((ctx.step.tag ?? '').split(','))) {
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = { x: t.x, y: t.y, radius: 0, kind: 'target' };
        }
      }
      return best;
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
      if (!near(ctx, a.x, a.y, step.radius ?? 7)) return false;
      if (step.tag && p.vehicleTag !== step.tag) {
        ctx.q.hint = 'Bring the vehicle';
        return false;
      }
      if (step.withNpc && !host.passengerTags().includes(step.withNpc)) {
        ctx.q.hint = 'Your passenger is not on board';
        return false;
      }
      if (tooHot(ctx)) {
        ctx.q.hint = 'Lose the cops first';
        return false;
      }
      if (p.speed > 4 * PX_PER_M) {
        ctx.q.hint = 'Stop the vehicle';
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
  SURVIVE_TIMER: {
    check(ctx, dt) {
      ctx.q.timer -= dt;
      if (ctx.q.timer <= 0) return true;
      return !!ctx.step.orWantedCleared && ctx.q.stepTime > 3 && ctx.host.wantedLevel() === 0;
    },
    marker: () => null,
  },
};

/** EventBus-driven state machine that chains mission steps. */
export class QuestSystem {
  active: ActiveQuest | null = null;
  completed = new Set<string>();
  private bonus = new Map<string, number>();
  private unsub: (() => void)[] = [];

  constructor(
    private readonly host: QuestHost,
    private readonly quests: QuestDef[] = QUESTS,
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
    this.unsub.push(bus.on('PLAYER_DIED', () => this.fail('You were wiped out')));
    this.unsub.push(bus.on('PLAYER_BUSTED', () => this.fail('You were arrested')));
    this.unsub.push(
      bus.on('VEHICLE_DESTROYED', (e) => {
        if (e.vehicle.tag && this.protects(e.vehicle.tag)) this.fail('The vehicle was destroyed');
      }),
    );
    this.unsub.push(
      bus.on('NPC_KILLED', (e) => {
        if (e.npc.tag && this.protects(e.npc.tag)) this.fail('Your contact is dead');
      }),
    );
  }

  dispose(): void {
    for (const u of this.unsub) u();
    this.unsub.length = 0;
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
    return this.quests.find((q) => q.id === id);
  }
  /** Unlocked (prerequisites done) and not running. Completed quests can be replayed. */
  isAvailable(id: string): boolean {
    const def = this.byId(id);
    if (!def || this.active) return false;
    return def.requires.every((r) => this.completed.has(r));
  }
  /** The next story mission that has not been completed yet. */
  nextStoryQuest(): QuestDef | null {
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
    if (!def || this.active || !def.requires.every((r) => this.completed.has(r))) return false;
    this.active = { def, index: 0, timer: 0, stepTime: 0, done: false, hint: '' };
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
    q.timer = step.seconds ?? 0;
    for (const a of step.onStart ?? []) this.host.runQuestAction(a, q.def);
  }

  update(dt: number): void {
    const q = this.active;
    if (!q) return;
    const ctx = this.ctx();
    if (!ctx) return;
    q.stepTime += dt;
    q.hint = '';
    if (q.done || STEP_HANDLERS[ctx.step.type].check(ctx, dt)) this.advance();
  }

  private advance(): void {
    const q = this.active;
    if (!q) return;
    const step = q.def.steps[q.index]!;
    for (const a of step.onDone ?? []) this.host.runQuestAction(a, q.def);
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
    this.completed.add(q.def.id);
    this.bonus.delete(q.def.id);
    this.host.questEnded(q.def, 'completed', reward, '');
    this.host.bus.emit('QUEST_COMPLETED', { quest: q.def.id, reward });
  }

  fail(reason: string): void {
    const q = this.active;
    if (!q) return;
    this.active = null;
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
    return ctx ? STEP_HANDLERS[ctx.step.type].marker(ctx) : null;
  }

  /** HUD objective line with placeholders filled in. */
  objectiveText(): string {
    const ctx = this.ctx();
    if (!ctx) return '';
    const { step, q } = ctx;
    let text = step.text;
    if (text.includes('{place}')) text = text.replace('{place}', step.at ? this.host.resolveAnchor(step.at).label : '');
    if (text.includes('{n}')) text = text.replace('{n}', String(this.host.aliveTargets((step.tag ?? '').split(',')).length));
    if (text.includes('{time}')) {
      const s = Math.max(0, Math.ceil(q.timer));
      text = text.replace('{time}', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    }
    return text;
  }

  /** Every tag a quest's actions may have put into the world (for clean-up). */
  static tagsOf(def: QuestDef): string[] {
    const tags = new Set<string>();
    for (const step of def.steps) {
      if (step.tag) for (const t of step.tag.split(',')) tags.add(t);
      for (const a of [...(step.onStart ?? []), ...(step.onDone ?? [])]) if ('tag' in a) tags.add(a.tag);
    }
    return [...tags];
  }
}
