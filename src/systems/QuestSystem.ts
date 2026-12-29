import { TEXT } from '../data/text';
import { BOOTHS } from '../data/booths';
import type { BoothDef } from '../data/booths';
import { QUESTS, QUEST_TUNING } from '../data/quests';
import type { GameEvents } from '../core/EventBus';
import type { QuestDef, QuestStepDef, QuestStepType, StepAction, StoryQuestDef } from '../data/quests';
import type { AnchorSpec } from '../world/WorldMap';
import { PX_PER_M, atWheel, holdFor, unmet, heat, revealed } from './quest/context';
import type { QuestHost, QuestMarker, ActiveQuest, StepCtx, StepPolled, StepHandlers } from './quest/context';
import { locations } from './quest/locations';
import { vehicles } from './quest/vehicles';
import { encounters } from './quest/encounters';
import { driving } from './quest/driving';
import { pursuits } from './quest/pursuits';
import { work } from './quest/work';
export type { ActiveQuest, QuestHost, QuestMarker, TaggedState } from './quest/context';

/**
 * The booths this map holds: one whose place is not on it and that names no `fallback` (a booth
 * past the district, on the district's map) is not there. `locate` is the map's (`WorldMap.locate`).
 */
export function boothsOn(locate: (spec: AnchorSpec) => unknown, booths: BoothDef[] = BOOTHS): BoothDef[] {
  return booths.filter((b) => b.at.fallback !== undefined || locate(b.at) !== null);
}

/**
 * The story missions this map can play: those whose booth is on it and whose `needs` are all
 * on it (a mission at the airport is played only on the city's map).
 */
export function storyOn(locate: (spec: AnchorSpec) => unknown, quests: StoryQuestDef[] = QUESTS, booths: BoothDef[] = BOOTHS): StoryQuestDef[] {
  const here = new Set(boothsOn(locate, booths).map((b) => b.id));
  return quests.filter((q) => here.has(q.booth) && (q.needs ?? []).every((spec) => locate(spec) !== null));
}

/**
 * STEP TYPE REGISTRY — the behaviour of each objective kind. Quests in
 * `data/quests.ts` only reference these by name. Each sees steps of its own kind. The checks
 * for a target the types require stay: written jobs are JSON, which the compiler never sees.
 * The handlers live in `quest/`, by theme. A new kind goes at the end of this list.
 */
export const STEP_HANDLERS: StepHandlers = {
  GO_TO_LOCATION: locations.GO_TO_LOCATION,
  TALK_TO_NPC: encounters.TALK_TO_NPC,
  STEAL_VEHICLE: vehicles.STEAL_VEHICLE,
  LOSE_WANTED_LEVEL: encounters.LOSE_WANTED_LEVEL,
  DELIVER_VEHICLE: vehicles.DELIVER_VEHICLE,
  FIND_ITEM: encounters.FIND_ITEM,
  WAIT_AT: locations.WAIT_AT,
  LOOK_AT: locations.LOOK_AT,
  SURVIVE_TIMER: locations.SURVIVE_TIMER,
  PHOTO_OF: encounters.PHOTO_OF,
  VISIT_ALL: locations.VISIT_ALL,
  FOLLOW: driving.FOLLOW,
  RACE: driving.RACE,
  WRECK_VEHICLE: vehicles.WRECK_VEHICLE,
  LEAVE_VEHICLE: vehicles.LEAVE_VEHICLE,
  ASK_ALL: encounters.ASK_ALL,
  CHOOSE_ONE: encounters.CHOOSE_ONE,
  COLLECT: encounters.COLLECT,
  CATCH: pursuits.CATCH,
  SHADOW: pursuits.SHADOW,
  PICK_UP: work.PICK_UP,
  LIFT_VEHICLE: work.LIFT_VEHICLE,
  SPRAY: work.SPRAY,
};

/** The handler of a step of any kind. Give it only a step of that `type`: the compiler cannot tie the two. */
const polled = (type: QuestStepType): StepPolled => STEP_HANDLERS[type];

/**
 * EventBus-driven state machine that chains mission steps. It runs the story missions
 * it is given and jobs offered to it while the game runs (`offer`): any `QuestDef`.
 */
export class QuestSystem {
  /** A step's own ways to fail the quest and to be lost (`StepCtx.fail`, `lose`), made once. */
  private readonly failed = (reason: string): void => this.fail(reason);
  private readonly lost = (reason: string): boolean => this.lose(reason);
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
    if (!q || !f || !player || speed < f.speed || q.index < (f.from ?? 0) || q.knocks > f.knocks) return;
    q.knocks++;
    if (q.knocks > f.knocks) {
      this.slip('broken');
      return;
    }
    q.warn = 2.5;
    q.warnText = TEXT.mission.hints.careful(f.knocks - q.knocks);
  }

  private protects(tag: string): boolean {
    const step = this.step();
    return !!step && (step.inVehicle === tag || !!step.protect?.includes(tag));
  }
  step(): QuestStepDef | null {
    return this.active ? (this.active.def.steps[this.active.index] ?? null) : null;
  }
  private ctx(): StepCtx | null {
    const step = this.step();
    return this.active && step ? { host: this.host, q: this.active, step, fail: this.failed, lose: this.lost } : null;
  }

  /** Notes something in the quest being played (`{ do: 'note' }`). */
  note(fact: string): void {
    const q = this.active;
    if (q && !q.facts.includes(fact)) q.facts.push(fact);
  }
  /** Whether a step or an action is for this quest as it went: its `if` noted, its `unless` not. */
  private holds(c: { if?: string; unless?: string }): boolean {
    const facts = this.active?.facts ?? [];
    return (c.if === undefined || facts.includes(c.if)) && (c.unless === undefined || !facts.includes(c.unless));
  }
  private run(list: StepAction[] = []): void {
    const q = this.active;
    for (const a of list) {
      // an action may have ended the quest
      if (this.active !== q) return;
      if (!this.holds(a)) continue;
      const { if: _if, unless: _unless, ...action } = a;
      this.host.runAction(action as StepAction);
    }
  }
  /**
   * A rule is broken: the step's time is up (`late`), its speed limit was broken once too often
   * (`fast`), the fragile load broke (`broken`). The quest fails, unless the step (the load) says
   * what happens instead (`orElse`): then that is done, and the rule is off.
   */
  slip(what: 'late' | 'fast' | 'broken'): void {
    const q = this.active;
    if (!q) return;
    const orElse = what === 'broken' ? q.def.fragile?.orElse : this.step()?.orElse;
    if (!orElse) {
      this.fail(what === 'late' ? TEXT.mission.tooLate : what === 'fast' ? TEXT.mission.tooFast : TEXT.mission.broken);
      return;
    }
    if (what !== 'broken') {
      q.eased = true;
      q.legLeft = Infinity;
      q.over = 0;
    }
    this.run(orElse);
  }

  /**
   * The current step is lost (`LOSABLE`: the car got away, the race was lost, the one shadowed
   * noticed). With an `orElse` that is done and the step is over (true); else the quest fails.
   */
  lose(reason: string): boolean {
    const q = this.active;
    const orElse = this.step()?.orElse;
    if (!q) return false;
    if (!orElse) {
      this.fail(reason);
      return false;
    }
    this.run(orElse);
    if (this.active !== q) return false;
    q.lost = true;
    return true;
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
  /** Unlocked (prerequisites done) and nothing running that would not give way. Completed quests can be replayed. */
  isAvailable(id: string): boolean {
    if (this.active && (!this.active.def.yields || this.active.def.id === id)) return false;
    const story = this.story(id);
    return story ? story.requires.every((r) => this.completed.has(r)) : this.jobs.has(id);
  }
  /** The next story mission that has not been completed yet. */
  nextStoryQuest(): StoryQuestDef | null {
    return this.quests.find((q) => !this.completed.has(q.id) && q.requires.every((r) => this.completed.has(r))) ?? null;
  }
  /** A booth is this player's own once a mission it gave is done. Nothing of it is kept: it follows from the missions done. */
  owns(booth: string): boolean {
    return this.quests.some((q) => q.booth === booth && this.completed.has(q.id));
  }
  /**
   * What a booth can offer this player now, in the order it does: the missions not done yet,
   * as the story has them, then the ones done before, to be played again.
   */
  offers(booth: string): StoryQuestDef[] {
    const open = this.quests.filter((q) => q.booth === booth && this.isAvailable(q.id));
    return [...open.filter((q) => !this.completed.has(q.id)), ...open.filter((q) => this.completed.has(q.id))];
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
    // what gives way is put aside, silently
    if (this.active) this.fail('');
    this.active = {
      def, index: 0, timer: 0, left: def.limit ?? Infinity, legLeft: Infinity, knocks: 0, warn: 0, warnText: '',
      stepTime: 0, done: false, hint: '', visited: [], started: false, over: 0, strikes: 0, eased: false, lost: false,
      // what they did before is noted from the start
      facts: Object.entries(def.recalls ?? {}).flatMap(([fact, key]) => (this.host.remembers(key) ? [fact] : [])),
    };
    this.host.bus.emit('QUEST_STARTED', { quest: id });
    this.enterStep();
    return true;
  }

  private enterStep(): void {
    const q = this.active!;
    // a step of another branch is passed over
    while (q.def.steps[q.index] && !this.holds(q.def.steps[q.index]!)) q.index++;
    const step = q.def.steps[q.index];
    if (!step) {
      this.complete();
      return;
    }
    q.done = false;
    q.eased = false;
    q.lost = false;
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
    this.run(step.onStart);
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
    if (q.left <= 0) {
      this.fail(TEXT.mission.tooLate);
      return;
    }
    if (q.legLeft <= 0) {
      this.slip('late');
      if (this.active !== q) return;
    }
    if (q.warn > 0) q.warn -= dt;
    // the vehicle the step is for is gone: it could never be done
    const own = atWheel(ctx) ? null : this.host.tagged(ctx.step.inVehicle!);
    if (own && !(own.exists && own.alive)) {
      this.fail(TEXT.mission.carLost);
      return;
    }
    // on the way to that vehicle nothing is carried yet: the limit is for its own wheel
    if (!own && ctx.step.maxKmh !== undefined && !q.eased && this.speeding(ctx, dt)) return;
    const met = q.lost || q.done || polled(ctx.step.type).check(ctx, dt);
    if (this.active !== q) return; // the step failed it
    if (met || q.lost) {
      // there, but not as asked (on foot, in a van…): it counts once they are; a step lost is over as it is
      const why = q.lost ? '' : unmet(ctx);
      if (!why) {
        this.advance();
        return;
      }
      q.hint = why;
    } else if (own) q.hint = unmet(ctx);
    else if (ctx.step.hidden && !q.hint) {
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
      this.slip('fast');
      return this.active !== q;
    }
    q.warn = 2.5;
    q.warnText = TEXT.mission.hints.slowDown(ctx.step.maxKmh!, T.strikes - q.strikes + 1);
    return false;
  }

  private advance(): void {
    const q = this.active;
    if (!q) return;
    const step = q.def.steps[q.index]!;
    this.run(step.onDone);
    // an action may have failed / ended the quest
    if (this.active !== q) return;
    this.host.bus.emit('QUEST_STEP_DONE', { quest: q.def.id, step: q.index });
    q.index++;
    this.enterStep();
  }

  private complete(): void {
    const q = this.active;
    if (!q) return;
    // as it went: the first ending whose fact was noted, else the plain one
    const ending = q.def.endings?.find((e) => q.facts.includes(e.if));
    const reward = Math.round((ending?.reward ?? q.def.reward) * this.getBonus(q.def.id));
    this.active = null;
    if (this.story(q.def.id)) this.completed.add(q.def.id);
    this.jobs.delete(q.def.id);
    this.bonus.delete(q.def.id);
    if (q.def.remembered) this.host.remember(q.def.id, ending?.if ?? '');
    this.host.questEnded(q.def, 'completed', reward, '', ending?.completeText ?? q.def.completeText);
    this.host.bus.emit('QUEST_COMPLETED', { quest: q.def.id, reward, ending: ending?.if ?? '' });
  }

  fail(reason: string): void {
    const q = this.active;
    if (!q) return;
    this.active = null;
    this.jobs.delete(q.def.id);
    this.bonus.delete(q.def.id);
    this.host.questEnded(q.def, 'failed', 0, reason, q.def.failText);
    this.host.bus.emit('QUEST_FAILED', { quest: q.def.id, reason });
  }

  /** Dialog to run when the player talks to the NPC carrying `tag`, if that is the objective. */
  dialogFor(tag: string): string | null {
    const ctx = this.ctx();
    return (ctx && polled(ctx.step.type).talk?.(ctx, tag)) || null;
  }

  marker(): QuestMarker | null {
    const ctx = this.ctx();
    if (!ctx) return null;
    const own = (): QuestMarker | null => {
      // first to the vehicle the step is for
      const car = atWheel(ctx) ? null : this.host.tagged(ctx.step.inVehicle!);
      if (car?.exists && car.alive) return { x: car.x, y: car.y, radius: 0, kind: 'vehicle' };
      return this.placeOf(ctx);
    };
    const told = ctx.q.told;
    if (!told) return own();
    if (!told.marker || told.marker.kind === 'place') return told.marker;
    // someone or something that moves: where this browser draws it, while it is near enough to be drawn
    const seen = own();
    return seen && seen.kind !== 'place' ? seen : told.marker;
  }
  /** Where the step itself sends the player. */
  private placeOf(ctx: StepCtx): QuestMarker | null {
    return ctx.step.hidden && !revealed(ctx) ? null : polled(ctx.step.type).marker(ctx);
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
      if (step.inVehicle) tags.add(step.inVehicle);
      for (const p of step.people ?? []) tags.add(p.tag);
      for (const a of [...(step.onStart ?? []), ...(step.onDone ?? []), ...(step.orElse ?? [])]) if ('tag' in a) tags.add(a.tag);
    }
    for (const a of def.fragile?.orElse ?? []) if ('tag' in a) tags.add(a.tag);
    return [...tags];
  }
}
