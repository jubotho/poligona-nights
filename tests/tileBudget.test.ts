import { describe, expect, it } from 'vitest';
import { LRUCache } from '3d-tiles-renderer/core';
import { GOOGLE_3D } from '../src/data/google3d';
import { TileBudget } from '../src/render/three/tileBudget';

const B = GOOGLE_3D.budget;

/**
 * Runs the budget for `seconds`, checked every quarter second as GoogleTiles3D does;
 * `need(f)` is how full the tiles in view at factor f leave the memory. The factors it went through.
 */
function run(b: TileBudget, need: (f: number) => number, seconds: number): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds; t += 0.25) if (b.update(need(b.factor), 0.25)) seen.push(b.factor);
  return seen;
}

// the tiles in view shrink about with the square of the error they are refined to
const field = (full: number) => (f: number) => full / (f * f);

describe('the memory of Google’s tiles', () => {
  it('leaves the quality step alone while the tiles in view fit', () => {
    const b = new TileBudget(B);
    expect(run(b, field(B.over * 0.95), 60)).toEqual([]);
    expect(b.factor).toBe(1);
  });

  it('draws the city coarser until the tiles in view fit, then holds still', () => {
    const b = new TileBudget(B);
    // further into the open: at the step's sharpness its tiles need almost all the memory
    const steps = run(b, field(0.94), 3);
    expect(steps.length).toBeGreaterThan(0);
    expect(field(0.94)(b.factor)).toBeLessThanOrEqual(B.over);
    // a factor at a time, `settle` seconds apart, never past `most`
    for (let i = 1; i < steps.length; i++) expect(steps[i]! / steps[i - 1]!).toBeCloseTo(B.coarser, 5);
    expect(steps.length).toBeLessThanOrEqual(Math.ceil(3 / B.settle));
    const held = b.factor;
    expect(run(b, field(0.94), 120)).toEqual([]);
    expect(b.factor).toBe(held);
  });

  it('steps twice as far, at once, when the memory is spent already', () => {
    const b = new TileBudget(B);
    // in the middle of the field, turned to the horizon in one go: three times what the memory holds
    const need = field(3);
    // a spent memory reads as full, whatever more the view wants
    const seen = run(b, (f) => Math.min(1, need(f)), 0.75);
    expect(seen[0]).toBeCloseTo(B.coarser * B.coarser, 5);
    expect(need(b.factor)).toBeLessThanOrEqual(1);
    expect(run(b, (f) => Math.min(1, need(f)), 2).length).toBeLessThanOrEqual(1);
    expect(need(b.factor)).toBeLessThanOrEqual(B.over);
  });

  it('never goes coarser than `most`', () => {
    const b = new TileBudget(B);
    run(b, () => 2, 60);
    expect(b.factor).toBe(B.most);
  });

  it('comes back to the step’s sharpness once there is room again, slowly', () => {
    const b = new TileBudget(B);
    run(b, field(1.4), 5);
    expect(b.factor).toBeGreaterThan(1);
    // back among the blocks: far fewer tiles in view
    expect(run(b, field(0.3), B.wait - 0.5)).toEqual([]);
    run(b, field(0.3), 60);
    expect(b.factor).toBe(1);
  });

  it('reads the tiles in use from the library’s own cache (GoogleTiles3D.fill)', () => {
    const c = new LRUCache() as unknown as LRUCache & { usedSet: Set<unknown> };
    const tile = {};
    c.add(tile, () => {});
    c.setMemoryUsage(tile, 1000);
    expect(c.usedSet).toBeInstanceOf(Set);
    expect(c.usedSet.has(tile)).toBe(true);
    expect(c.getMemoryUsage(tile)).toBe(1000);
  });
});
