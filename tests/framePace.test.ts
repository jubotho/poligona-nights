// The frame cap (core/FramePace.ts): which ticks of the screen become frames.
import { describe, expect, it } from 'vitest';
import { FRAME_CAP, QUALITY_STEPS } from '../src/data/quality';
import { FramePace } from '../src/core/FramePace';
import { QualityGovernor } from '../src/render/QualityGovernor';

/**
 * A screen of `hz` ticking for `seconds`, each tick up to `jitter` ms off, with a page that
 * takes `work` ms to draw a frame (the browser then calls it at the first tick after it is
 * done). Returns the gaps between the frames drawn in the last second, ms.
 */
function play(pace: FramePace, hz: number, seconds: number, { jitter = 0, work = 0 as number | ((k: number) => number), from = 0, whole = false } = {}): number[] {
  const period = 1000 / hz;
  const frames: number[] = [];
  let busyUntil = -1;
  let seed = 7;
  const noise = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 2 * jitter;
  for (let k = 0; k * period < seconds * 1000; k++) {
    const tick = from + k * period;
    if (tick < busyUntil) continue;
    // `whole`: a browser that tells its time in whole milliseconds
    const now = whole ? Math.round(tick) : tick + noise();
    if (!pace.draws(now)) continue;
    frames.push(now);
    busyUntil = tick + (typeof work === 'number' ? work : work(k));
  }
  const last = frames.filter((t) => t > from + (seconds - 1) * 1000);
  return last.slice(1).map((t, i) => t - last[i]!);
}
const fps = (gaps: number[]): number => 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length);
const spread = (gaps: number[]): number => Math.max(...gaps) - Math.min(...gaps);

describe('the frame cap', () => {
  it('draws every tick of a screen no quicker than the cap, and of any screen while it is off', () => {
    for (const hz of [30, 50, 60, 72, 75]) expect(fps(play(new FramePace(60, true), hz, 4)), `${hz} Hz`).toBeCloseTo(hz, 0);
    for (const hz of [60, 90, 120, 144]) expect(fps(play(new FramePace(60, false), hz, 4)), `${hz} Hz`).toBeCloseTo(hz, 0);
  });

  it('on a quicker screen draws every second, third or fourth tick: evenly, and never more than the cap', () => {
    const want: [number, number][] = [[90, 45], [100, 50], [120, 60], [144, 48], [165, 55], [240, 60]];
    for (const [hz, to] of want) {
      const pace = new FramePace(60, true);
      const gaps = play(pace, hz, 4);
      expect(fps(gaps), `${hz} Hz`).toBeCloseTo(to, 0);
      expect(spread(gaps), `${hz} Hz is drawn evenly`).toBeLessThan(0.01);
      expect(pace.rate, `${hz} Hz`).toBeCloseTo(to, 0);
    }
  });

  it('holds its pace when the ticks come a millisecond early or late (a browser that rounds its clock)', () => {
    for (const [hz, to] of [[90, 45], [120, 60]] as const) {
      const gaps = play(new FramePace(60, true), hz, 6, { jitter: 1 });
      expect(fps(gaps), `${hz} Hz`).toBeCloseTo(to, 0);
      // every frame the same number of ticks after the one before (each end of a gap up to a millisecond off)
      for (const g of gaps) expect(Math.abs(g - 1000 / to), `${hz} Hz`).toBeLessThan(2.01);
    }
  });

  it('reads the screen right from a clock of whole milliseconds, and from a page that misses two ticks in five', () => {
    for (const [hz, to] of [[90, 45], [120, 60], [144, 48]] as const) {
      const pace = new FramePace(60, true);
      expect(fps(play(pace, hz, 5, { whole: true })), `${hz} Hz`).toBeCloseTo(to, 0);
      expect(pace.rate, `${hz} Hz`).toBeCloseTo(to, 0);
    }
    // 120 Hz, and two frames in five take longer than a tick: 86 frames a second without a cap, 60 with it
    const heavy = (k: number): number => (k % 5 < 2 ? 12 : 4);
    expect(fps(play(new FramePace(60, false), 120, 5, { work: heavy }))).toBeGreaterThan(80);
    const gaps = play(new FramePace(60, true), 120, 5, { work: heavy });
    expect(fps(gaps)).toBeCloseTo(60, 0);
    expect(spread(gaps)).toBeLessThan(0.01);
  });

  it('holds nothing back from a page too slow to reach the cap, and says nothing of how fast it could be', () => {
    // 120 Hz, a frame takes 20 ms: drawn at every third tick, as without a cap
    const capped = new FramePace(60, true);
    const slow = play(capped, 120, 5, { work: 20 });
    expect(fps(slow)).toBeCloseTo(fps(play(new FramePace(60, false), 120, 5, { work: 20 })), 3);
    expect(fps(slow)).toBeCloseTo(40, 0);
    // a slow page on a 60 Hz screen ticks like a 30 Hz screen: no rate is claimed from that
    const page = new FramePace(60, true);
    play(page, 60, 5, { work: 25 });
    expect(page.rate).toBe(Infinity);
  });

  it('follows its switch at once, and finds the pace again after the page was away', () => {
    const pace = new FramePace(60, true);
    expect(fps(play(pace, 120, 3))).toBeCloseTo(60, 0);
    pace.on = false;
    expect(fps(play(pace, 120, 3, { from: 3000 }))).toBeCloseTo(120, 0);
    expect(pace.rate).toBe(Infinity);
    pace.on = true;
    // back after a minute in another tab
    expect(fps(play(pace, 120, 3, { from: 66000 }))).toBeCloseTo(60, 0);
  });

  it('is on for a phone and off for a computer until the player says', () => {
    expect(FRAME_CAP.on).toEqual({ computer: false, phone: true });
    expect(FRAME_CAP.fps).toBe(QUALITY_STEPS.full);
  });
});

describe('the quality step under the frame cap', () => {
  const run = (g: QualityGovernor, rate: number, seconds: number, most: number): number[] => {
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += 1 / rate) if (g.frame(1 / rate, true, most)) seen.push(g.level);
    return seen;
  };

  it('does not take 45 frames a second for slow where the cap allows 45 (a 90 Hz screen), and steps up from there', () => {
    const held = new QualityGovernor(QUALITY_STEPS, 4);
    held.level = 2;
    expect(run(held, 45, 60, 45).every((l) => l < 2)).toBe(true);
    expect(held.level).toBeLessThan(2);
    // the same frames with nothing holding them are neither fast nor slow enough to step
    const free = new QualityGovernor(QUALITY_STEPS, 4);
    free.level = 2;
    run(free, 45.5, 60, Infinity);
    expect(free.level).toBe(2);
  });

  it('still steps down when the page falls short of what the cap allows, until it does not', () => {
    const g = new QualityGovernor(QUALITY_STEPS, 4);
    // 28 frames a second on the sharpest step, 15% more on each one below: 28, 32, 37
    for (let t = 0; t < 20; ) {
      const rate = 28 * Math.pow(1.15, g.level);
      g.frame(1 / rate, true, 45);
      t += 1 / rate;
    }
    expect(g.level).toBe(2);
  });
});
