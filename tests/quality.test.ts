import { describe, expect, it } from 'vitest';
import { QUALITY, QUALITY_STEPS } from '../src/data/quality';
import { QualityGovernor } from '../src/render/QualityGovernor';

/** Feeds `seconds` of frames at `fps`; returns the steps it went through. */
function run(g: QualityGovernor, fps: number | ((level: number) => number), seconds: number, judge = true): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds; ) {
    const f = typeof fps === 'number' ? fps : fps(g.level);
    if (g.frame(1 / f, judge)) seen.push(g.level);
    t += 1 / f;
  }
  return seen;
}

describe('quality steps', () => {
  it('every ladder goes from sharpest to lightest', () => {
    for (const ladder of [QUALITY.computer, QUALITY.phone]) {
      for (let i = 1; i < ladder.length; i++) {
        expect(ladder[i]!.pixelRatio).toBeLessThanOrEqual(ladder[i - 1]!.pixelRatio);
        expect(ladder[i]!.errorTarget).toBeGreaterThanOrEqual(ladder[i - 1]!.errorTarget);
        expect(ladder[i]!.distance).toBeLessThanOrEqual(ladder[i - 1]!.distance);
        expect(ladder[i]!.carModels).toBeLessThanOrEqual(ladder[i - 1]!.carModels);
      }
    }
  });

  it('stays sharp while frames are fast, and judges nothing outside play', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    expect(run(g, 60, 30)).toEqual([]);
    expect(run(g, 10, 30, false)).toEqual([]);
    expect(g.level).toBe(0);
  });

  it('keeps stepping down when each step helps only a little (a slow processor)', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    // 20 fps on the sharpest step, 8% faster on each one below
    run(g, (l) => 20 * Math.pow(1.08, l), 20);
    expect(g.level).toBe(3);
  });

  it('steps down while slow, until it is fast enough', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    // each step down makes it a third faster: 30 → 40 → 53 fps
    const steps = run(g, (l) => 30 * Math.pow(4 / 3, l), 20);
    expect(steps).toEqual([1, 2]);
  });

  it('a lone stutter is not counted', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    let n = 0;
    expect(run(g, () => (++n % 30 === 0 ? 4 : 60), 20)).toEqual([]);
  });

  it('steps back up after a long fast stretch, and waits longer when that was too much', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    // fast on step 1 and lower, too slow on step 0
    const speed = (l: number): number => (l === 0 ? 35 : 60);
    expect(run(g, speed, 3)).toEqual([1]);
    const first = run(g, speed, 40);
    // tried step 0 after `upAfter`, was too slow, went back; tried again only after twice as long
    expect(first.slice(0, 2)).toEqual([0, 1]);
    expect(first.length).toBeLessThanOrEqual(4);
  });

  it('undoes steps down that did not help (a phone held at 30 fps) and holds', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    const steps = run(g, 30, 25);
    expect(steps).toEqual([1, 2, 0]);
    expect(g.level).toBe(0);
  });
});
