import { describe, expect, it } from 'vitest';
import * as core from '3d-tiles-renderer/core';
import { LRUCache, TilesRendererBase } from '3d-tiles-renderer/core';
import { GOOGLE_3D } from '../src/data/google3d';
import { TILE_LOADING, TILE_PARSING, TileBudget, tileMemory } from '../src/render/three/tileBudget';

const B = GOOGLE_3D.budget;

/**
 * Runs the budget for `seconds`, checked every quarter second as GoogleTiles3D does;
 * `need(f)` is how full the tiles in view at factor f leave the memory, `reloads(f)` how many
 * tiles a second are asked for again soon after they were let go. The factors it went through.
 */
function run(b: TileBudget, need: (f: number) => number, seconds: number, reloads: (f: number) => number = () => 0): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds; t += 0.25) if (b.update(need(b.factor), reloads(b.factor) * 0.25, 0.25)) seen.push(b.factor);
  return seen;
}

// the memory the tiles in view take shrinks about as the error they are refined to grows
// (measured on a 2560 × 1440 screen: 0.84 of it at ×1.5, 0.71 at ×2, 0.48 at ×3)
const field = (full: number) => (f: number) => full / f;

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
    // `coarser` levels at a time, `settle` seconds apart, never past `most`
    for (let i = 1; i < steps.length; i++) expect(steps[i]! / steps[i - 1]!).toBeCloseTo(B.level ** B.coarser, 5);
    expect(steps.length).toBeLessThanOrEqual(Math.ceil(3 / B.settle));
    const held = b.factor;
    expect(run(b, field(0.94), 120)).toEqual([]);
    expect(b.factor).toBe(held);
  });

  it('steps twice as far, at once, when the memory is spent already', () => {
    const b = new TileBudget(B);
    // in the middle of the field, turned to the horizon in one go: twice what the memory holds
    const need = field(2);
    // a spent memory reads as full, whatever more the view wants
    const seen = run(b, (f) => Math.min(1, need(f)), 0.75);
    expect(seen[0]).toBeCloseTo(B.level ** (2 * B.coarser), 5);
    // twice that again a check later, while the memory is still spent: out of it in half a second
    expect(seen[1]).toBeCloseTo(B.level ** (4 * B.coarser), 5);
    expect(need(b.factor)).toBeLessThan(B.full);
    run(b, (f) => Math.min(1, need(f)), 3);
    expect(need(b.factor)).toBeLessThanOrEqual(B.over);
  });

  // the view in front fits, but the memory lets go of the tiles behind: turning on the spot,
  // some 150 a second come back at the step's sharpness, none from ×2 (measured on the district's tiles)
  const spin = (f: number) => (f < 2 ? 150 : 0);

  it('turning on the spot: coarser, a step a window, until the tiles all round fit', () => {
    const b = new TileBudget(B);
    const steps = run(b, field(0.45), 10, spin);
    // it does not run off while the reloads of the last step are still coming in
    steps.slice(0, 4).forEach((f, i) => expect(f).toBeCloseTo(B.level ** ((i + 1) * B.coarser), 5));
    expect(b.factor).toBeGreaterThanOrEqual(2);
  });

  it('keeps turning: tries sharper ever more rarely, and asks for almost nothing again', () => {
    const b = new TileBudget(B);
    let reloaded = 0;
    const undone: number[] = [];
    for (let t = 0; t < 600; t += 0.25) {
      const before = b.factor;
      const n = spin(b.factor) * 0.25;
      reloaded += n;
      if (b.update(0.2, n, 0.25) && b.factor > before && before > 1.5) undone.push(t);
    }
    // a step sharper into the reloads waits twice as long as the last undone one, up to `waitMost`
    const gaps = undone.slice(1).map((t, i) => t - undone[i]!);
    expect(gaps.at(-1)!).toBeGreaterThan(8 * gaps[0]!);
    expect(gaps.at(-1)!).toBeLessThan(B.waitMost + 30);
    // of the tiles the view would have asked for again without it, a few in a hundred
    expect(reloaded).toBeLessThan(0.05 * 150 * 600);
    // never coarser than it needs: the tiles all round fit from ×2
    expect(b.factor).toBeLessThan(2 * B.level ** B.coarser);
  });

  it('once the turning is over, sharp again', () => {
    const b = new TileBudget(B);
    run(b, () => 0.2, 300, spin);
    expect(b.factor).toBeGreaterThan(1.5);
    // stood still, looking ahead: the longest wait, one try that holds, then every `wait` seconds
    run(b, () => 0.2, B.waitMost + B.relapse + 40);
    expect(b.factor).toBe(1);
  });

  it('a reload now and then (driving back past a corner) changes nothing', () => {
    const b = new TileBudget(B);
    expect(run(b, field(0.45), 60, () => 0.5)).toEqual([]);
  });

  it('never goes coarser than `most`', () => {
    const b = new TileBudget(B);
    run(b, () => 2, 60);
    expect(b.factor).toBeLessThanOrEqual(B.most);
    expect(b.factor * B.level).toBeGreaterThan(B.most);
    expect(run(b, () => 2, 10)).toEqual([]);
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

  it('knows the library’s tiles on their way in (GoogleTiles3D.keepLoading)', () => {
    const states = core as unknown as Record<string, number>;
    expect(states.LOADING).toBe(TILE_LOADING);
    expect(states.PARSING).toBe(TILE_PARSING);
    const tiles = new TilesRendererBase() as unknown as { loadingTiles: unknown };
    expect(tiles.loadingTiles).toBeInstanceOf(Set);
  });
});

describe('how much of a device’s memory Google’s tiles may hold', () => {
  const M = GOOGLE_3D.memory;
  const plain = { minTiles: M.minTiles, maxTiles: M.maxTiles, minBytes: M.minBytes, maxBytes: M.maxBytes };

  it('a device that does not say how much it has, or has little, holds the plain memory', () => {
    expect(tileMemory(M, null)).toEqual(plain);
    expect(tileMemory(M, 4)).toEqual(plain);
    expect(tileMemory(M, 0.5)).toEqual(plain);
  });

  it('a device that says it has more holds more: what the largest size it reaches gives, in whatever order they are listed', () => {
    const sizes = [...M.device].sort((a, b) => a.gb - b.gb);
    for (const [i, d] of sizes.entries()) {
      const next = sizes[i + 1]?.gb ?? Infinity;
      for (const gb of [d.gb, (d.gb + Math.min(next, d.gb * 2)) / 2]) {
        if (gb >= next) continue;
        expect(tileMemory(M, gb)).toEqual({ ...plain, minBytes: d.minBytes, maxBytes: d.maxBytes });
        expect(tileMemory({ ...M, device: [...M.device].reverse() }, gb)).toEqual(tileMemory(M, gb));
      }
    }
    // past the largest, the largest: how much the graphics card holds is not known
    const most = sizes.at(-1)!;
    expect(tileMemory(M, 64).maxBytes).toBe(most.maxBytes);
  });

  it('more memory never means fewer tiles, and no device gives the tiles more than a fifth of what it says it has', () => {
    let before = plain.maxBytes;
    for (const gb of [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64]) {
      const m = tileMemory(M, gb);
      expect(m.maxBytes).toBeGreaterThanOrEqual(before);
      before = m.maxBytes;
      // the tiles out of view are kept, close under the most: a `min` far under it asks for them again on every turn
      expect(m.minBytes).toBeLessThan(m.maxBytes);
      expect(m.minBytes).toBeGreaterThanOrEqual(0.8 * m.maxBytes);
      if (m.maxBytes > plain.maxBytes) expect(m.maxBytes).toBeLessThanOrEqual((gb * 1e9) / 5);
    }
  });

  it('holds the sharpest step all round on a large window: 2.2 GB measured at 3024 × 1562, on a device with 16 GB', () => {
    expect(tileMemory(M, 16).minBytes).toBeGreaterThan(2.25e9);
    // and what the view in front uses there (0.87 GB) stays well under the part that makes the city coarser
    expect(0.87e9).toBeLessThan(B.under * tileMemory(M, 16).maxBytes);
  });

  it('a phone keeps its own small memory, whatever it says it has', () => {
    const P = GOOGLE_3D.phone.memory;
    for (const gb of [null, 4, 8, 16]) expect(tileMemory(P, gb)).toEqual(P);
    expect(P.maxBytes).toBeLessThan(M.maxBytes);
  });
});
