import { FIRST_THROWER, FROST, GEAR, getThrower, isThrower } from '../data/frost';
import { pace } from '../entities/frost';
import { aloft } from '../entities/parachute';
import { TEXT } from '../data/text';
import type { ThrowerDef } from '../data/frost';
import { aimOf, handOf } from './aiming';
import type { Slot } from './Slot';

/** A press is kept so long (s) for a thrower still in its pause. */
export const PRESS_KEPT = 0.35;

/**
 * A player's throwers of frost (`src/data/frost.ts`): the one in hand and each one's load,
 * and what the warm things they wear do for them; which they have is `game/Inventory.ts`.
 * The trigger (`fire`, held: `Player.wantFire`) is pulled in the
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

  /** The throwers they have (`game/Inventory.ts`): snowballs, then the ones got, in the order got. */
  get owned(): string[] {
    return this.s.inventory.of('thrower').map((d) => d.id);
  }

  /** Cups they carry: each thaws them once (`GearDef.cup`). */
  get cups(): number {
    let n = 0;
    for (const d of GEAR) if (d.cup) n += this.s.inventory.count(d.id);
    return n;
  }

  /** A cup of cocoa (the `warm` intent): thawed at once, and a moment nobody can freeze them. */
  warm(): boolean {
    const f = this.s.player.frost;
    const inv = this.s.inventory;
    const cup = GEAR.find((d) => d.cup && inv.has(d.id));
    // held in freeze tag only a teammate frees them
    if (!cup || (f.frozen <= 0 && f.cold < 0.15) || this.s.g.freezeTag.held(this.s.id)) return false;
    inv.take(cup.id);
    f.frozen = 0;
    f.cold = 0;
    f.immune = FROST.immune;
    this.s.messages.notify(TEXT.frost.cocoa(this.cups), '#ffb37a');
    return true;
  }

  /** Cold does not slow their throwing (gloves). */
  private steady = false;

  /** What they wear works on them: how much cold gets through, how fast they thaw (each step, and in a browser on being told). */
  wear(): void {
    let taken = 1,
      warmth = 1,
      steady = false;
    const inv = this.s.inventory;
    for (const d of GEAR) {
      if (d.cup || !inv.has(d.id)) continue;
      taken *= d.coldTaken ?? 1;
      warmth *= d.warmth ?? 1;
      steady ||= !!d.steady;
    }
    this.s.coldTaken = taken * this.s.eating.now.cold;
    this.s.player.warmth = warmth;
    this.steady = steady;
  }

  /** A thrower is theirs (the verb `giveItem`): in hand, its load full. */
  give(id: string): void {
    if (!isThrower(id)) return;
    this.s.inventory.add(id);
    if (!this.s.inventory.has(id)) return;
    this.held = id;
    this.winding = 0;
    this.loads[id] = getThrower(id).load;
    this.s.messages.notify(TEXT.frost.inHand(getThrower(id).name), '#9fdcff');
  }

  /** One they have, in hand (chosen in the inventory). */
  hold(id: string): boolean {
    if (id === this.held || !this.owned.includes(id)) return false;
    this.held = id;
    this.cooldown = Math.max(this.cooldown, 0.25);
    this.winding = 0;
    this.s.messages.notify(TEXT.frost.inHand(this.def.name), '#9fdcff');
    return true;
  }

  /** The next one they have, in hand. */
  next(): boolean {
    const owned = this.owned;
    return owned.length > 1 && this.hold(owned[(owned.indexOf(this.held) + 1) % owned.length]!);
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

  /** They could throw now: on foot in the street (not up in the air over it), free to act (what their load holds aside). */
  get ready(): boolean {
    const s = this.s,
      p = s.player;
    return s.state === 'playing' && !s.halted && !s.dialog.active && !p.vehicle && !p.dead && !p.fling && p.indoor === '' && p.frost.frozen <= 0 && !aloft(p);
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
    s.g.shots.fire(d, from.x, from.y, at.x, at.y, s.id, 0, s.player.level, at.z);
    // cold hands throw slower (gloves keep them steady)
    this.cooldown = 1 / d.rate / s.eating.now.throws / (this.steady ? 1 : Math.max(0.45, pace(s.player.frost)));
    s.tally.add('frost.thrown');
    return load - 1;
  }
}
