import { FIRST_THROWER, FROST, GEAR_BY_ID, getThrower, isThrower } from '../data/frost';
import { pace } from '../entities/frost';
import { TEXT } from '../data/text';
import type { ThrowerDef } from '../data/frost';
import { aimOf, handOf } from './aiming';
import type { Slot } from './Slot';

/** A press is kept so long (s) for a thrower still in its pause. */
export const PRESS_KEPT = 0.35;

/**
 * A player's throwers of frost (`src/data/frost.ts`): the ones they have, the one in hand
 * and each one's load. The trigger (`fire`, held: `Player.wantFire`) is pulled in the
 * world's step, where the world is stepped (the game server, a game alone): a shot goes
 * into the world's `Shots`, at the point the player aims at (`game/aiming.ts`); a throw
 * leaves the hand only once the arm has gone back (`windup`). A browser of the shared world
 * is only told the one in hand and its load (`Me.arms`).
 */
export class Arsenal {
  /** The one in hand. */
  held = FIRST_THROWER;
  /** Shots left in each one's load, by id (one never fired: a full load). */
  loads: Record<string, number> = {};
  private cooldown = 0;
  private refill = 0;
  private wasDown = false;
  /** A press of a single-shot thrower not fired yet (the cooldown): kept so long, then dropped. */
  private pressed = 0;
  /** Seconds left of the arm going back for a throw on its way (0: none). */
  winding = 0;

  constructor(private readonly s: Slot) {}

  /** The flag of the save that lists the throwers bought (snowballs are everyone's). */
  static readonly FLAG = 'arms';

  /** The throwers they have: snowballs, then the ones bought, in the order bought (kept in the save's flags: told to a browser too). */
  get owned(): string[] {
    const bought = this.s.flags[Arsenal.FLAG];
    const list = typeof bought === 'string' && bought ? bought.split(',').filter(isThrower) : [];
    return [FIRST_THROWER, ...list.filter((id) => id !== FIRST_THROWER)];
  }

  /** The flags of the save that list what keeps them warm, worn for good, and the cups of cocoa they carry. */
  static readonly GEAR = 'gear';
  static readonly CUPS = 'cocoa';

  /** They wear this (`GEAR`: a jacket, a heater, gloves). */
  wears(id: string): boolean {
    const w = this.s.flags[Arsenal.GEAR];
    return typeof w === 'string' && w.split(',').includes(id);
  }

  /** Cups of cocoa they carry. */
  get cups(): number {
    const n = this.s.flags[Arsenal.CUPS];
    return typeof n === 'number' && n > 0 ? Math.floor(n) : 0;
  }

  /** Something warm is theirs (a shop sold it): worn from now on, or one more cup. */
  giveGear(id: string): void {
    const d = GEAR_BY_ID.get(id);
    if (!d) return;
    const f = this.s.flags;
    if (d.cup) f[Arsenal.CUPS] = this.cups + 1;
    else if (!this.wears(id)) {
      const w = f[Arsenal.GEAR];
      f[Arsenal.GEAR] = typeof w === 'string' && w ? `${w},${id}` : id;
    }
    this.wear();
    this.s.messages.notify(TEXT.frost.wearing(d.name), '#ffb37a');
  }

  /** A cup of cocoa (the `warm` intent): thawed at once, and a moment nobody can freeze them. */
  warm(): boolean {
    const f = this.s.player.frost;
    // held in freeze tag only a teammate frees them
    if (this.cups < 1 || (f.frozen <= 0 && f.cold < 0.15) || this.s.g.freezeTag.held(this.s.id)) return false;
    this.s.flags[Arsenal.CUPS] = this.cups - 1;
    f.frozen = 0;
    f.cold = 0;
    f.immune = FROST.immune;
    this.s.messages.notify(TEXT.frost.cocoa(this.cups), '#ffb37a');
    return true;
  }

  /** What they wear works on them: how much cold gets through, how fast they thaw (each step, and in a browser on being told). */
  wear(): void {
    let taken = 1,
      warmth = 1;
    for (const d of GEAR_BY_ID.values()) {
      if (!this.wears(d.id)) continue;
      taken *= d.coldTaken ?? 1;
      warmth *= d.warmth ?? 1;
    }
    this.s.coldTaken = taken;
    this.s.player.warmth = warmth;
  }

  /** A thrower is theirs (a shop sold it): in hand, its load full. */
  give(id: string): void {
    if (!isThrower(id)) return;
    const owned = this.owned;
    if (!owned.includes(id)) this.s.flags[Arsenal.FLAG] = [...owned.slice(1), id].join(',');
    this.held = id;
    this.winding = 0;
    this.loads[id] = getThrower(id).load;
    this.s.messages.notify(TEXT.frost.inHand(getThrower(id).name), '#9fdcff');
  }

  /** The next one they have, in hand. */
  next(): boolean {
    const owned = this.owned;
    if (owned.length < 2) return false;
    this.held = owned[(owned.indexOf(this.held) + 1) % owned.length]!;
    this.cooldown = Math.max(this.cooldown, 0.25);
    this.winding = 0;
    this.s.messages.notify(TEXT.frost.inHand(this.def.name), '#9fdcff');
    return true;
  }

  reset(): void {
    this.held = FIRST_THROWER;
    this.loads = {};
    this.cooldown = this.refill = this.winding = 0;
    this.wasDown = false;
  }

  get def(): ThrowerDef {
    return getThrower(isThrower(this.held) ? this.held : FIRST_THROWER);
  }

  /** Shots left in the load of the one in hand. */
  get load(): number {
    const d = this.def;
    return this.loads[d.id] ?? d.load;
  }

  /** They could throw now: on foot in the street, free to act (what their load holds aside). */
  get ready(): boolean {
    const s = this.s,
      p = s.player;
    return s.state === 'playing' && !s.halted && !s.dialog.active && !p.vehicle && !p.dead && !p.fling && p.indoor === '' && p.frost.frozen <= 0;
  }

  /** One step of the world: reload, and fire while the trigger is held. */
  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    const d = this.def;
    this.wear();
    let load = this.load;
    this.cooldown -= dt;
    // a load is made again shot by shot, firing or not
    if (load < d.load) {
      this.refill += dt;
      while (this.refill >= d.reload && load < d.load) {
        this.refill -= d.reload;
        load++;
      }
    } else this.refill = 0;
    if (p.wantFire && !this.wasDown) this.pressed = PRESS_KEPT;
    else this.pressed = Math.max(0, this.pressed - dt);
    this.wasDown = p.wantFire;
    const pull = d.auto ? p.wantFire : this.pressed > 0;
    const can = this.ready && load >= 1;
    if (!can) this.winding = 0;
    else if (this.winding > 0) {
      this.winding -= dt;
      if (this.winding <= 0) load = this.release(load);
    } else if (pull && this.cooldown <= d.windup) {
      // the arm goes back while the last throw's pause runs out, so holding on throws at the full rate
      this.pressed = 0;
      this.winding = Math.max(d.windup, this.cooldown);
      if (this.winding <= 0) load = this.release(load);
    }
    this.loads[d.id] = load;
  }

  /** The shot leaves the hand, for where the player looks now; the load left. */
  private release(load: number): number {
    const s = this.s,
      d = this.def;
    this.winding = 0;
    const at = aimOf(s, d);
    const from = handOf(s, at);
    s.g.shots.fire(d, from.x, from.y, at.x, at.y, s.id, 0, at.z);
    // cold hands throw slower (gloves keep them steady)
    this.cooldown = 1 / d.rate / (this.wears('gloves') ? 1 : Math.max(0.45, pace(s.player.frost)));
    s.tally.add('frost.thrown');
    return load - 1;
  }
}
