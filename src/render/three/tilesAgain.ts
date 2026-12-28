/** When tiles that did not come are asked for again (`GOOGLE_3D.again`). */
export interface AgainConfig {
  /** Seconds after a tile is first seen not to have come. */
  after: number;
  /** The longest wait (seconds): each asking that fails again waits twice as long. */
  most: number;
}

/**
 * When Google's tiles that did not come are asked for again.
 *
 * The tiles library asks for a tile once: one our server could not give (it was starting
 * again, the line dropped, Google did not answer) stays a hole, the city coarse there until
 * the page is opened anew. So a while after a tile is seen not to have come, all such are
 * asked for again; while some still do not come, twice as long is waited each time, up to
 * `most`, so a tile that will never come costs a request every few minutes and no more.
 */
export class TilesAgain {
  /** Seconds waited before the next asking. */
  private wait: number;
  /** When the next asking is due (ms); 0 while no tile is known not to have come. */
  private at = 0;

  constructor(private readonly cfg: AgainConfig) {
    this.wait = cfg.after;
  }

  /** True when the tiles that did not come are to be asked for again now. `missing`: some have not come. */
  due(missing: boolean, now: number): boolean {
    if (!missing) {
      // none missing a whole wait after they were asked for again: they came
      if (this.at && now >= this.at) {
        this.at = 0;
        this.wait = this.cfg.after;
      }
      return false;
    }
    if (!this.at) {
      this.at = now + this.wait * 1000;
      return false;
    }
    if (now < this.at) return false;
    this.wait = Math.min(this.wait * 2, this.cfg.most);
    this.at = now + this.wait * 1000;
    return true;
  }
}
