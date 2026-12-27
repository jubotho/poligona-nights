import type { QUALITY_STEPS } from '../data/quality';

type Steps = typeof QUALITY_STEPS;

/**
 * Picks the quality step (src/data/quality.ts) from how fast frames are drawn: one
 * step down when the median frame of a window is slow, one step up after a long fast
 * stretch, waiting longer each time a step up turns out too slow, and undoing steps
 * down that did not help. Pure: real frame times in, a step out; nothing else.
 */
export class QualityGovernor {
  /** 0 is the sharpest step. */
  level = 0;
  private samples: number[] = [];
  private sum = 0;
  private settle = 0;
  private fastFor = 0;
  private upAfter: number;
  /** Seconds since the last step up (Infinity: none yet). */
  private sinceUp = Infinity;
  /** Steps down in a row, and the median frame before the first of them: did they help? */
  private drops = 0;
  private before = 0;
  private holdDown = 0;

  constructor(
    private readonly steps: Steps,
    /** How many steps there are. */
    private readonly count: number,
  ) {
    this.upAfter = steps.upAfter;
  }

  /** The most frames a second the page is let draw (the frame cap on a quick screen); Infinity: as many as it can. */
  private most = Infinity;

  /**
   * A frame took `dt` seconds of real time. `judge` is false when its speed says nothing
   * (the menu, a hidden page). `most`: the frames a second the page is held to, if it is.
   * Returns true when the step changed.
   */
  frame(dt: number, judge: boolean, most = Infinity): boolean {
    this.most = most;
    if (!judge || dt <= 0 || dt > 0.25) return false;
    this.sinceUp += dt;
    this.holdDown = Math.max(0, this.holdDown - dt);
    if (this.settle > 0) {
      this.settle -= dt;
      return false;
    }
    this.samples.push(dt);
    this.sum += dt;
    if (this.sum < this.steps.window) return false;
    const med = median(this.samples);
    const window = this.sum;
    this.samples.length = 0;
    this.sum = 0;
    return this.judge(med, window);
  }

  private judge(med: number, window: number): boolean {
    const s = this.steps;
    // held to fewer frames than the thresholds were written for: judged in proportion
    const part = Math.min(1, this.most / s.full);
    const slow = med > 1 / (s.slowFps * part);
    const fast = med < 1 / (s.fastFps * part);
    if (!slow) this.drops = 0;
    if (slow && this.drops >= 2 && med > this.before * (1 - s.minGain)) {
      // two steps down and no faster: not the picture's fault, so undo them and hold
      const back = this.drops;
      this.drops = 0;
      this.holdDown = s.holdDown;
      return this.go(this.level - back);
    }
    if (slow) {
      this.fastFor = 0;
      if (this.level >= this.count - 1 || this.holdDown > 0) return false;
      // a step up that was soon too slow: wait twice as long before the next one
      if (this.sinceUp < this.upAfter) this.upAfter = Math.min(s.upAfterMax, this.upAfter * 2);
      if (this.drops++ === 0) this.before = med;
      return this.go(this.level + 1);
    }
    if (!fast) {
      this.fastFor = 0;
      return false;
    }
    this.fastFor += window;
    if (this.level === 0 || this.fastFor < this.upAfter) return false;
    this.sinceUp = 0;
    return this.go(this.level - 1);
  }

  private go(level: number): boolean {
    const l = Math.max(0, Math.min(this.count - 1, level));
    this.fastFor = 0;
    this.samples.length = 0;
    this.sum = 0;
    if (l === this.level) return false;
    this.level = l;
    this.settle = this.steps.settle;
    return true;
  }
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1]!;
}
