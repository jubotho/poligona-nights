import { WORLD_CONFIG } from '../data/world';
import type { Game } from '../Game';

/**
 * Money that comes by itself while you play: `WORLD_CONFIG.income.perSecond` each
 * second of play, while the player holds less than `upTo`. Quiet: the cash counter
 * ticks up, nothing pops up. Nothing comes while knocked out or arrested.
 */
export class Income {
  /** Seconds of play since the last payment (part of the game's state). */
  private timer = 0;

  constructor(private readonly g: Game) {}

  reset(): void {
    this.timer = 0;
  }

  /** Inside the fixed step while playing; `dt` is real seconds of play. */
  update(dt: number): void {
    const g = this.g;
    const { perSecond, upTo } = WORLD_CONFIG.income;
    if (g.life.downKind || g.player.cash >= upTo) {
      this.timer = 0;
      return;
    }
    this.timer += dt;
    if (this.timer < 1) return;
    this.timer -= 1;
    g.addCash(Math.min(perSecond, upTo - g.player.cash), undefined, undefined, true);
  }
}
