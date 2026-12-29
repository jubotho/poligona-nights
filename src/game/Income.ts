import { WORLD_CONFIG } from '../data/world';
import type { DownKind } from './PlayerLife';

/** What it needs of its player: whether they are down, what they hold, and a way to pay them. */
interface IncomeHost {
  readonly life: { readonly downKind: DownKind };
  readonly player: { readonly cash: number };
  readonly home: { readonly safe: number };
  addCash(amount: number, x?: number, y?: number, quiet?: boolean): void;
}

/**
 * Money that comes by itself while you play: `WORLD_CONFIG.income.perSecond` each
 * second of play, while the player holds less than `upTo`, in the pocket and in the safe of
 * their home together (putting it away must not start it again). Quiet: the cash counter
 * ticks up, nothing pops up. Nothing comes while knocked out or arrested.
 */
export class Income {
  /** Seconds of play since the last payment (part of the game's state). */
  private timer = 0;

  constructor(private readonly s: IncomeHost) {}

  reset(): void {
    this.timer = 0;
  }

  /** Inside the fixed step while playing; `dt` is real seconds of play. */
  update(dt: number): void {
    const s = this.s;
    const { perSecond, upTo } = WORLD_CONFIG.income;
    const held = s.player.cash + s.home.safe;
    if (s.life.downKind || held >= upTo) {
      this.timer = 0;
      return;
    }
    this.timer += dt;
    if (this.timer < 1) return;
    this.timer -= 1;
    s.addCash(Math.min(perSecond, upTo - held), undefined, undefined, true);
  }
}
