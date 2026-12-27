import { M, clamp01, dist } from '../core/math';
import { ICE, PEEL } from '../data/frost';
import type { Game } from '../Game';

/** A patch of ice on the ground: where, how wide (px), when it was made (the world's time). */
export interface IcePatch {
  id: number;
  x: number;
  y: number;
  r: number;
  born: number;
  /** A banana's peel (`data/food.ts`), not ice: as slippery, and it spins the car that comes over it. */
  peel?: boolean;
}

/**
 * Ice on the road (`g.ice`, docs/tasks/frost.md, stage 4): patches a snow bomb or an Айсберг
 * leave where they land. A car on one slides (`Vehicle.ice`, set by the physics, which a
 * browser runs on ahead too: so a browser is told the patches, whole, when they change).
 * Also the cars whose engine a shot froze: no pull until it thaws (only cars no player
 * drives, so the controls told with them are the ones they are driven with).
 */
export class Ice {
  list: IcePatch[] = [];
  /** Changes each time a patch comes or goes (what a browser was told is compared with it). */
  rev = 0;

  constructor(private readonly g: Game) {}

  /** A new patch (the oldest melts at once when there are too many). */
  add(x: number, y: number, r: number, peel = false): void {
    // one on top of another: the newer is the wider of the two
    const near = this.list.find((p) => !!p.peel === peel && dist(p.x, p.y, x, y) < Math.max(p.r, r) * 0.5);
    if (near) {
      near.r = Math.max(near.r, r);
      near.born = this.g.time;
    } else {
      // peels and ice each make room for their own
      const same = this.list.filter((p) => !!p.peel === peel);
      if (same.length >= (peel ? PEEL.most : ICE.most)) this.list.splice(this.list.indexOf(same[0]!), 1);
      this.list.push({ id: this.g.newId(), x, y, r, born: this.g.time, ...(peel ? { peel } : {}) });
    }
    this.rev++;
  }

  /** How icy the ground is at (x, y): 1 on a patch, less towards its edge, 0 off them. */
  at(x: number, y: number): number {
    let k = 0;
    for (const p of this.list) {
      const d = dist(p.x, p.y, x, y);
      if (d >= p.r) continue;
      k = Math.max(k, clamp01((p.r - d) / (ICE.edge * M)));
    }
    return k;
  }

  /**
   * How hard a peel under it turns a car (rad/s², + to its right): by where it lies and the car's
   * speed alone, so a browser running ahead of the server spins the car the same.
   */
  twist(x: number, y: number, speed: number): number {
    for (const p of this.list) {
      if (!p.peel || dist(p.x, p.y, x, y) >= p.r) continue;
      return (p.id % 2 ? 1 : -1) * PEEL.twist * clamp01(speed / (PEEL.full * M));
    }
    return 0;
  }

  private lasts(p: IcePatch): number {
    return p.peel ? PEEL.lasts : ICE.lasts;
  }

  /** A patch's size as drawn (it shrinks as it melts): 0..1. */
  left(p: IcePatch): number {
    return clamp01((this.lasts(p) - (this.g.time - p.born)) / ICE.melt);
  }

  /** Where the world is stepped: patches melt; cars with a frozen engine stand on their brakes. */
  update(dt: number): void {
    if (this.list.some((p) => this.g.time - p.born >= this.lasts(p))) {
      this.list = this.list.filter((p) => this.g.time - p.born < this.lasts(p));
      this.rev++;
    }
    for (const v of this.g.vehicles) {
      if (v.engineFrozen <= 0) continue;
      v.engineFrozen = Math.max(0, v.engineFrozen - dt);
      if (v.driver === 'player') continue;
      v.input.throttle = 0;
    }
  }

  /** A browser: the server's patches, whole. */
  told(rows: readonly (readonly [number, number, number, number, number, number])[]): void {
    this.list = rows.map(([id, x, y, r, born, peel]) => ({ id, x, y, r, born, ...(peel ? { peel: true } : {}) }));
    this.rev++;
  }

  reset(): void {
    this.list.length = 0;
    this.rev++;
  }
}
