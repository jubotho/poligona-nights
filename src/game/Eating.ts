import { M, clamp } from '../core/math';
import { EATING, FOOD_BY_ID, FOODS, LEFTOVERS, STREET_FOODS } from '../data/food';
import type { BoostDef, FoodDef } from '../data/food';
import { BALLOON } from '../data/onFoot';
import { TEXT } from '../data/text';
import { AIR, floats } from '../entities/balloon';
import { aloft } from '../entities/parachute';
import type { Slot } from './Slot';

/** Something eaten that still works: the seconds left of it, its slump with them. */
export interface Eaten {
  id: string;
  left: number;
  /** A gum: how long it has been a bubble in the air, and when it bursts (s; drawn as it first flies). */
  flown?: number;
  bursts?: number;
}

/** One at work, for the screen: what is left of it (s, and 0..1); `tired`: the slump after it. */
interface Shown {
  food: FoodDef;
  left: number;
  part: number;
  tired: boolean;
}

/** All they ate, together: the best of each, never one on top of the other. */
interface Effects {
  cold: number;
  throws: number;
  most: number;
  hides: number;
  slips: number;
  hushes: boolean;
  regen: number;
}

const NOTHING: Readonly<Effects> = { cold: 1, throws: 1, most: Infinity, hides: 1, slips: 1, hushes: false, regen: 0 };

/** The whole time of a boost: it, and what comes after. */
const whole = (b: BoostDef): number => b.seconds + (b.slump?.seconds ?? 0);

/**
 * What a player eats (`src/data/food.ts`, carried in `game/Inventory.ts`): health at once, and
 * boosts that work for a while. It is played where the world is stepped (the game server, a game
 * alone); a browser of the shared world is told its own (`Me.ate`), and moves its hero by them as
 * the server does (`Player.boost`), and of the others what they have just eaten, to show it over
 * them (`PlayerRow`).
 */
export class Eating {
  active: Eaten[] = [];
  /** What they do together (how the hero moves by them: `Player.boost`). */
  now: Readonly<Effects> = NOTHING;
  /** What they have just eaten, for the others to read ('' nothing). */
  told = '';
  private toldLeft = 0;
  /** Until the next bite (s, `EATING.pause`). */
  private wait = 0;

  constructor(private readonly s: Slot) {}

  reset(): void {
    this.active = [];
    this.told = '';
    this.toldLeft = 0;
    this.wait = 0;
    this.apply();
  }

  /** The part of a boost still to come before its slump (s); 0 in the slump. */
  private working(a: Eaten): number {
    return Math.max(0, a.left - (FOOD_BY_ID.get(a.id)?.boost?.slump?.seconds ?? 0));
  }

  /** For the screen: each at work, what is left of it (s, and 0..1), and whether it is the slump after it. */
  shown(): Shown[] {
    return this.active.flatMap((a): Shown[] => {
      const food = FOOD_BY_ID.get(a.id);
      const b = food?.boost;
      if (!food || !b) return [];
      const left = this.working(a);
      if (left > 0) return [{ food, left, part: clamp(left / b.seconds, 0, 1), tired: false }];
      return b.slump ? [{ food, left: a.left, part: clamp(a.left / b.slump.seconds, 0, 1), tired: true }] : [];
    });
  }

  /** One of these can be eaten now, and why not. */
  private refusal(d: FoodDef): string {
    const s = this.s,
      p = s.player;
    if (s.state === 'menu' || s.dialog.active || p.dead || p.fling) return TEXT.food.notNow;
    if (d.drops) return p.indoor || aloft(p) || p.vehicle?.flight || p.frost.frozen > 0 || (p.vehicle && !s.driving) ? TEXT.food.peelOutside : '';
    // in freeze tag only a teammate thaws
    if (d.boost?.thaws && s.tagTeam) return TEXT.food.notNow;
    // one gum, one bubble: a new one would start the time of the one in the air anew
    if (d.boost?.lift && p.airborne) return TEXT.food.inAir;
    if (p.frost.frozen > 0 && !d.boost?.thaws) return TEXT.food.frozen;
    if (!d.boost && p.health >= p.maxHealth) return TEXT.food.full;
    return '';
  }

  /**
   * What the key eats: at the wheel a peel to throw behind first; else, in the order of the
   * registry, the first that would do something and is not at work already. With as many boosts at
   * work as there may be, none that would push one out: that is chosen in the inventory. Null: nothing.
   */
  next(): FoodDef | null {
    const s = this.s;
    const order = s.driving ? [...LEFTOVERS, ...STREET_FOODS, ...FOODS] : [...STREET_FOODS, ...FOODS, ...LEFTOVERS];
    const full = this.active.filter((a) => this.working(a) > 0).length >= EATING.most;
    return order.find((d) => s.inventory.has(d.id) && !(full && d.boost) && !this.active.some((a) => a.id === d.id) && !this.refusal(d)) ?? null;
  }

  /** A player's own bite (the `eat` intent): a moment after the last one, for each is told to everyone near. */
  bite(id?: string): boolean {
    if (this.wait > 0 || !this.eat(id)) return false;
    this.wait = EATING.pause;
    return true;
  }

  /** Eat this, or what `next` says. */
  eat(id?: string): boolean {
    const s = this.s;
    const d = id === undefined ? this.next() : (FOOD_BY_ID.get(id) ?? null);
    if (!d || !s.inventory.has(d.id)) return false;
    const no = this.refusal(d);
    if (no) {
      s.messages.notify(no, '#ffc233');
      return false;
    }
    s.inventory.take(d.id);
    this.told = d.id;
    this.toldLeft = EATING.told;
    if (d.drops) {
      this.drop(d.drops);
      return true;
    }
    if (d.heal) s.player.heal(d.heal);
    if (d.leaves) s.inventory.add(d.leaves);
    if (d.boost) this.start(d, d.boost);
    s.messages.notify(TEXT.food.ate(d.name, d.boost?.says ?? TEXT.food.healed(d.heal ?? 0)), d.icon.color === '#2c2c34' ? '#ffd83d' : d.icon.color);
    s.audio.pickup();
    return true;
  }

  private start(d: FoodDef, b: BoostDef): void {
    // the same again only starts its time anew; one too many takes the place of the one nearest its end
    this.active = this.active.filter((a) => a.id !== d.id);
    const busy = this.active.filter((a) => this.working(a) > 0);
    if (busy.length >= EATING.most) {
      const least = busy.reduce((x, y) => (this.working(y) < this.working(x) ? y : x));
      this.stop(least);
    }
    this.active.push({ id: d.id, left: whole(b) });
    if (b.thaws) {
      const f = this.s.player.frost;
      f.frozen = 0;
      f.cold = 0;
      f.immune = Math.max(f.immune, b.seconds);
    }
    this.apply();
  }

  /** A boost ends before its time: what comes after it still comes, and nobody is kept from freezing any more. */
  private stop(a: Eaten): void {
    const b = FOOD_BY_ID.get(a.id)?.boost;
    if (b?.thaws) this.s.player.frost.immune = 0;
    if (b?.slump) a.left = Math.min(a.left, b.slump.seconds);
    else this.active = this.active.filter((o) => o !== a);
  }

  /** A round of freeze tag starts: nobody goes into it safe from the cold. */
  fairPlay(): void {
    for (const a of [...this.active]) if (FOOD_BY_ID.get(a.id)?.boost?.thaws) this.stop(a);
    this.apply();
  }

  /** A peel, behind them or behind their car. */
  private drop(width: number): void {
    const s = this.s;
    const b = s.driving ?? s.player;
    const back = (s.driving ? s.driving.halfL : s.player.radius) + (width / 2 + 0.6) * M;
    s.g.ice.add(b.x - Math.cos(b.angle) * back, b.y - Math.sin(b.angle) * back, (width / 2) * M, true);
  }

  /** One step of the world: the time runs, health comes back. */
  update(dt: number): void {
    this.wait = Math.max(0, this.wait - dt);
    if (this.toldLeft > 0 && (this.toldLeft -= dt) <= 0) this.told = '';
    if (!this.active.length) return;
    for (const a of this.active) if (!this.fly(a, dt)) a.left -= dt;
    this.active = this.active.filter((a) => a.left > 0);
    this.apply();
    if (this.now.regen && !this.s.player.dead) this.s.player.heal(this.now.regen * dt);
  }

  /**
   * A gum whose bubble holds them in the air: the time it has there runs, not the time it is
   * chewed, and at the end of it the bubble bursts. When that is, nobody is told before.
   */
  private fly(a: Eaten, dt: number): boolean {
    const s = this.s,
      p = s.player;
    if (!floats(p) || p.indoor !== '' || !FOOD_BY_ID.get(a.id)?.boost?.lift) return false;
    a.bursts ??= s.g.rng.range(BALLOON.bursts.min, BALLOON.bursts.max);
    a.flown = (a.flown ?? 0) + dt;
    if (a.flown >= a.bursts) {
      a.left = 0;
      p.air = AIR.burst;
      s.g.audio.burst(p.x, p.y);
      s.messages.notify(TEXT.food.burst, '#ff7ab8');
    } else if (a.flown >= a.bursts - BALLOON.strain && p.air !== AIR.strain) {
      p.air = AIR.strain;
      s.g.audio.creak(p.x, p.y);
    }
    return true;
  }

  /** What all of it does together, for the systems that ask (`now`) and for the hero's legs (`Player.boost`). */
  private apply(): void {
    const move = this.s.player.boost;
    let run = 1,
      slow = 1,
      jump = 1,
      sink = Infinity,
      lift = 0;
    const e: Effects = { ...NOTHING };
    for (const a of this.active) {
      const b = FOOD_BY_ID.get(a.id)?.boost;
      if (!b) continue;
      if (this.working(a) <= 0) {
        slow = Math.min(slow, b.slump?.run ?? 1);
        continue;
      }
      run = Math.max(run, b.run ?? 1);
      jump = Math.max(jump, b.jump ?? 1);
      sink = Math.min(sink, b.sink ?? Infinity);
      lift = Math.max(lift, b.lift ?? 0);
      e.cold = Math.min(e.cold, b.cold ?? 1);
      e.throws = Math.max(e.throws, b.throws ?? 1);
      e.most = Math.min(e.most, b.most ?? Infinity);
      e.hides = Math.max(e.hides, b.hides ?? 1);
      e.slips = Math.max(e.slips, b.slips ?? 1);
      e.regen = Math.max(e.regen, b.regen ?? 0);
      e.hushes ||= !!b.hushes;
    }
    move.run = run * slow;
    move.jump = jump;
    move.sink = sink;
    move.lift = lift;
    this.now = this.active.length ? e : NOTHING;
  }

  /** A browser: its own player's, as the server keeps them. */
  toldMine(rows: readonly (readonly [string, number])[]): void {
    // the last moment of one is told rounded to nothing
    this.active = rows.flatMap(([id, left]) => (left > 0 ? [{ id, left }] : []));
    this.apply();
  }

  /** A browser: another player's, what the others may see of it. */
  toldOf(ate: string): void {
    this.told = ate;
  }
}
