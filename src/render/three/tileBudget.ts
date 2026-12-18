/**
 * How Google's city keeps within the memory its tiles may hold (`GOOGLE_3D.memory`).
 *
 * The quality step (src/data/quality.ts) says how sharp the city should be, but how many
 * tiles that takes depends on where the player stands: over an open field to the horizon
 * the tiles in view can need more than the whole memory. Then the tile library throws each
 * tile away as soon as it has loaded (the memory is full) and asks for it again on the next
 * frame: hundreds of requests a second, answered at once from the browser's cache, and a
 * city that never gets sharp. So the city is drawn coarser while the tiles in use would
 * fill more than `over` of the memory, and sharper again, one small step at a time, once
 * they have left it well under (`under`) for `wait` seconds. Pure: how full in, a factor out.
 */
export interface TileBudgetCfg {
  /** Part of the memory the tiles in use may fill before the city is drawn coarser. */
  over: number;
  /** Under this part for `wait` seconds: a step sharper. */
  under: number;
  /** A step coarser multiplies the screen-space error by this; a step sharper divides it by `sharper`. */
  coarser: number;
  sharper: number;
  /** Seconds under `under` before a step sharper. */
  wait: number;
  /** The coarsest it goes, as a factor of the quality step's error. */
  most: number;
  /** Seconds after a step before the next step coarser: the tiles in use change only once the view has been drawn. */
  settle: number;
  /**
   * At least this full the memory is spent already and tiles are thrown away as they load:
   * how much more the view would need cannot be told, so the step is `coarser` squared, at once.
   */
  full: number;
}

export class TileBudget {
  /** How much coarser than the quality step the city is drawn now (1: as the step says). */
  factor = 1;
  private calm = 0;
  private since = Infinity;

  constructor(private readonly cfg: TileBudgetCfg) {}

  /**
   * `fill` is the part of the memory the tiles in use take now (1: all of it), measured
   * `dt` seconds after the last time. Returns true when the factor changed.
   */
  update(fill: number, dt: number): boolean {
    const c = this.cfg;
    this.since += dt;
    if (fill > c.over) {
      this.calm = 0;
      const spent = fill >= c.full;
      if (this.factor >= c.most || (!spent && this.since < c.settle)) return false;
      this.factor = Math.min(c.most, this.factor * (spent ? c.coarser * c.coarser : c.coarser));
      this.since = 0;
      return true;
    }
    if (fill >= c.under || this.factor <= 1) {
      this.calm = 0;
      return false;
    }
    this.calm += dt;
    if (this.calm < c.wait) return false;
    this.calm = 0;
    this.since = 0;
    this.factor = Math.max(1, this.factor / c.sharper);
    return true;
  }
}
