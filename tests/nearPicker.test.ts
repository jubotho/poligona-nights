import { describe, expect, it } from 'vitest';
import { NearPicker } from '../src/core/NearPicker';
import { Rng } from '../src/core/math';

describe('NearPicker', () => {
  const pts = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 100 - 1000, y: Math.floor(i / 20) * 100 - 1000 }));
  const picker = new NearPicker(pts, (p) => p, 150);
  const rng = new Rng(7);
  const r = (): number => rng.next();

  it('only picks items from the cells around the point', () => {
    for (let i = 0; i < 200; i++) {
      const p = picker.pick(-400, 300, 120, r)!;
      expect(Math.abs(p.x + 400)).toBeLessThanOrEqual(120 + 150);
      expect(Math.abs(p.y - 300)).toBeLessThanOrEqual(120 + 150);
    }
  });

  it('reaches every nearby item and returns null where there is nothing', () => {
    const seen = new Set<object>();
    let t = 0;
    // a deterministic sweep over [0, 1)
    for (let i = 0; i < 1000; i++) seen.add(picker.pick(0, 0, 100, () => (t = (t + 0.6180339887) % 1))!);
    expect(seen.size).toBeGreaterThan(4);
    expect(picker.pick(50_000, 50_000, 100, r)).toBeNull();
    expect(new NearPicker([], (p: { x: number; y: number }) => p, 10).empty).toBe(true);
  });

  it('lists everything near a point, and nothing far away', () => {
    const near = picker.within(0, 0, 100, []);
    expect(near.length).toBeGreaterThan(4);
    for (const p of near) expect(Math.hypot(p.x, p.y)).toBeLessThan(100 + 2 * 150 * Math.SQRT2);
    expect(picker.within(50_000, 50_000, 100, [])).toEqual([]);
  });
});
