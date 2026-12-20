import { M } from '../core/math';
import type { Npc } from '../entities/Npc';
import { FIRST_THROWER, getThrower, isThrower } from '../data/frost';
import { TEXT } from '../data/text';
import type { ThrowerDef } from '../data/frost';
import type { Slot } from './Slot';

/**
 * A player's throwers of frost (`src/data/frost.ts`): the ones they have, the one in hand
 * and each one's load. The trigger (`fire`, held: `Player.wantFire`) is pulled in the
 * world's step, where the world is stepped (the game server, a game alone): a shot goes
 * into the world's `Shots`, at the point the player aims at. A browser of the shared world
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

  constructor(private readonly s: Slot) {}

  /** The flag of the save that lists the throwers bought (snowballs are everyone's). */
  static readonly FLAG = 'arms';

  /** The throwers they have: snowballs, then the ones bought, in the order bought (kept in the save's flags: told to a browser too). */
  get owned(): string[] {
    const bought = this.s.flags[Arsenal.FLAG];
    const list = typeof bought === 'string' && bought ? bought.split(',').filter(isThrower) : [];
    return [FIRST_THROWER, ...list.filter((id) => id !== FIRST_THROWER)];
  }

  /** A thrower is theirs (a shop sold it): in hand, its load full. */
  give(id: string): void {
    if (!isThrower(id)) return;
    const owned = this.owned;
    if (!owned.includes(id)) this.s.flags[Arsenal.FLAG] = [...owned.slice(1), id].join(',');
    this.held = id;
    this.loads[id] = getThrower(id).load;
    this.s.messages.notify(TEXT.frost.inHand(getThrower(id).name), '#9fdcff');
  }

  /** The next one they have, in hand. */
  next(): boolean {
    const owned = this.owned;
    if (owned.length < 2) return false;
    this.held = owned[(owned.indexOf(this.held) + 1) % owned.length]!;
    this.cooldown = Math.max(this.cooldown, 0.25);
    this.s.messages.notify(TEXT.frost.inHand(this.def.name), '#9fdcff');
    return true;
  }

  reset(): void {
    this.held = FIRST_THROWER;
    this.loads = {};
    this.cooldown = this.refill = 0;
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

  /** One step of the world: reload, and fire while the trigger is held. */
  update(dt: number): void {
    const s = this.s;
    const p = s.player;
    const d = this.def;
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
    const pull = p.wantFire && (d.auto || !this.wasDown);
    this.wasDown = p.wantFire;
    const can = s.state === 'playing' && !s.halted && !s.dialog.active && !p.vehicle && !p.dead && !p.fling && p.indoor === '' && p.frost.frozen <= 0;
    if (pull && can && load >= 1 && this.cooldown <= 0) {
      const at = this.target(d.range * M);
      const a = Math.atan2(at.y - p.y, at.x - p.x);
      // from the hand, a little ahead and to the right
      const x = p.x + Math.cos(a) * 0.45 * M - Math.sin(a) * 0.25 * M,
        y = p.y + Math.sin(a) * 0.45 * M + Math.cos(a) * 0.25 * M;
      s.g.shots.fire(d, x, y, at.x, at.y, s.id, 0);
      load--;
      this.cooldown = 1 / d.rate;
      s.tally.add('frost.thrown');
    }
    this.loads[d.id] = load;
  }

  /**
   * Where to throw: the person or player nearest the line to the point aimed at (the
   * view aims at the ground, and a chest in the middle of the screen has the ground far
   * behind it), led by where they are going; else that point.
   */
  private target(range: number): { x: number; y: number } {
    const s = this.s;
    const g = s.g;
    const p = s.player;
    // along where they look (the view's point aimed at is off to the side of a camera over the
    // shoulder, and near when it looks down): as far as that point, at least a few metres
    const ux = Math.cos(p.lookYaw),
      uy = Math.sin(p.lookYaw);
    const len = Math.min(range, Math.max(7 * M, (p.aimX - p.x) * ux + (p.aimY - p.y) * uy));
    const ax = p.x + ux * len,
      ay = p.y + uy * len;
    const far = Math.min(range, len + 6 * M);
    let best = Infinity,
      bx = ax,
      by = ay,
      bvx = 0,
      bvy = 0;
    const consider = (x: number, y: number, vx: number, vy: number): void => {
      const along = (x - p.x) * ux + (y - p.y) * uy;
      if (along < 1.5 * M || along > far) return;
      const across = Math.abs(-(x - p.x) * uy + (y - p.y) * ux);
      // the further, the wider the cone a little: a phone's thumb is not a mouse
      const room = (1.1 + along / M / 25) * M;
      if (across > room) return;
      const score = across / room + along / far / 4;
      if (score >= best || !g.world.lineOfSight(p.x, p.y, x, y)) return;
      best = score;
      bx = x;
      by = y;
      bvx = vx;
      bvy = vy;
    };
    tmp.length = 0;
    for (const n of g.npcGrid.queryRadius(p.x + ux * far * 0.5, p.y + uy * far * 0.5, far * 0.5 + 3 * M, tmp)) {
      if (n.active && n.indoor === '' && n.frost.frozen <= 0) consider(n.x, n.y, n.vx, n.vy);
    }
    for (const o of g.slots) {
      if (o === s || !o.icePlay || !s.icePlay || o.player.vehicle || o.player.indoor !== '' || o.player.frost.frozen > 0) continue;
      consider(o.player.x, o.player.y, o.player.vx, o.player.vy);
    }
    if (best === Infinity) return { x: ax, y: ay };
    // led by how far they go while the shot flies
    const t = Math.hypot(bx - p.x, by - p.y) / (this.def.speed * M);
    return { x: bx + bvx * t, y: by + bvy * t };
  }
}

const tmp: Npc[] = [];
