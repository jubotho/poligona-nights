/** How many of the latest gaps between the screen's ticks are remembered (a second or so). */
const KEPT = 90;
/** Gaps asked of before the screen's pace is believed, and how many ticks pass between two readings of it. */
const ENOUGH = 20;
const READ_EVERY = 15;
/** A gap longer than this (ms) is the page away or stuck, not the screen's pace. */
const LONGEST = 100;
/**
 * The screen's own gap is looked for this far up the latest gaps, sorted (a fifth), and is
 * the mean of the ones within `NEAR` of that one.
 */
const LOW = 0.2;
const NEAR = 0.25;
/**
 * A screen up to this much quicker than the cap is left alone (72 and 75 Hz against a cap
 * of 60), and it keeps the choice away from the rates screens have: 90 Hz is every second
 * tick whether a gap reads 11.0 or 11.2 ms.
 */
const SLACK = 0.3;

/**
 * Which ticks of the screen become frames when frames are capped. The browser calls the
 * page once for every tick of the screen: 120 times a second on a 120 Hz phone, which then
 * draws all it can, runs hot and within a minute draws fewer frames than a 60 Hz one. Here
 * every tick is asked of, and with the cap on only every second, third… is drawn, evenly:
 * as many ticks apart as bring the frames nearest under the cap (120 Hz → 60, 90 Hz → 45,
 * 144 Hz → 48). A screen no quicker than the cap, and a page too slow to reach it, draw
 * every tick as before.
 *
 * The screen's pace is read from the ticks themselves. A page that misses a tick makes a
 * gap of two or three of the screen's own, never a shorter one, so the screen's gap is
 * among the short ones: one a fifth of the way up the latest gaps is taken (not the
 * shortest: a browser may round its clock to a millisecond), and the ones near it averaged
 * (8 and 9 ms read as the 8.33 they are). A page that draws 70 of a 120 Hz screen's frames
 * is so still seen for what it is, and a tick let pass costs nothing, so once the cap holds
 * ticks back the gaps are the screen's. Pure: times in (milliseconds), yes or no out.
 */
export class FramePace {
  /** The cap is on (the pause screen's switch). */
  on: boolean;
  /** Of this many ticks one is a frame (1: every tick). */
  every = 1;
  private readonly gaps: number[] = [];
  private next = 0;
  private sinceRead = 0;
  private ticked = -1;
  private drawn = -Infinity;
  /** The screen's own gap between ticks as read so far, ms (0: not known yet). */
  private period = 0;

  constructor(
    /** Frames a second at most while the cap is on. */
    private readonly fps: number,
    on: boolean,
  ) {
    this.on = on;
  }

  /** The screen ticked at `now` (ms): whether this tick is a frame. */
  draws(now: number): boolean {
    const gap = now - this.ticked;
    if (this.ticked >= 0 && gap > 0 && gap <= LONGEST) {
      this.gaps[this.next] = gap;
      this.next = (this.next + 1) % KEPT;
      if (this.gaps.length >= ENOUGH && ++this.sinceRead >= READ_EVERY) {
        this.sinceRead = 0;
        const sorted = [...this.gaps].sort((a, b) => a - b);
        const base = sorted[Math.floor(sorted.length * LOW)]!;
        let sum = 0;
        let n = 0;
        for (const g of sorted) {
          if (Math.abs(g - base) > base * NEAR) continue;
          sum += g;
          n++;
        }
        this.period = sum / n;
      }
    }
    this.ticked = now;
    this.every = this.on && this.period > 0 ? Math.max(1, Math.ceil(1000 / this.fps / this.period - SLACK)) : 1;
    // half a tick of leeway: a tick that comes a little early is still the one to draw
    if (this.every > 1 && now - this.drawn < (this.every - 0.5) * this.period) return false;
    this.drawn = now;
    return true;
  }

  /**
   * Frames a second while the page keeps up, when ticks are held back. Infinity when none
   * is: every tick is a frame, and how fast the screen ticks cannot be told from a page
   * that may itself be slow.
   */
  get rate(): number {
    return this.every > 1 ? 1000 / (this.every * this.period) : Infinity;
  }
}
