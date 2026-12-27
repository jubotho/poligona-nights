import { describe, expect, it } from 'vitest';
import { GroundGrid } from '../src/render/three/GroundGrid';
import { smooth } from '../src/render/three/heightField';

const block = (w: number, v: number): Float32Array => new Float32Array(w * w).fill(v);

describe('ground grid', () => {
  it('keeps the sharpest measurement: a coarser one never overwrites it', () => {
    const g = new GroundGrid(2);
    expect(g.merge(-4, -4, 8, block(8, 5), block(8, 8))).toBe(64); // coarse tiles first
    expect(g.merge(-4, -4, 8, block(8, 5.3), block(8, 2))).toBe(64); // finer tiles come in
    expect(g.merge(-4, -4, 8, block(8, 4.6), block(8, 8))).toBe(0); // coarse again: ignored
    expect(g.merge(-4, -4, 8, block(8, 5.31), block(8, 1.95))).toBe(0); // as good: ignored
    expect(g.get(0, 0)).toBeCloseTo(5.3);
    expect(g.heightAt(1, 1)).toBeCloseTo(5.3);
  });

  it('reads between cells, across chunks, and falls back where nothing is known', () => {
    const g = new GroundGrid(2);
    const h = new Float32Array(4);
    // cells (63, 0) (64, 0) / (63, 1) (64, 1): a chunk border runs between the columns
    h.set([0, 2, 0, 2]);
    g.merge(63, 0, 2, h, block(2, 1));
    expect(g.heightAt(64 * 2, 1)).toBeCloseTo(1); // halfway between the two column centres
    g.fallback = -7;
    expect(g.heightAt(500, 500)).toBe(-7);
    expect(Number.isNaN(g.get(500, 500))).toBe(true);
  });

  it('reads the same height as the four cells say, wherever it is asked: in a chunk, on its border, by a hole, after letting go', () => {
    const g = new GroundGrid(2);
    // a patch over four chunks (negative cells too), every seventh cell never measured
    const w = 40;
    const h = new Float32Array(w * w),
      e = new Float32Array(w * w);
    for (let k = 0; k < w * w; k++) {
      h[k] = Math.sin(k * 0.37) * 6 + (k % w) * 0.2;
      e[k] = k % 7 === 3 ? Infinity : 1;
    }
    g.merge(-20, -20, w, h, e);
    g.merge(64 - 20, -20, w, h, e);
    g.fallback = -3;
    /** The four cells round a point, weighed by how near each is: what `heightAt` must give. */
    const plain = (x: number, z: number): number => {
      const fi = x / 2 - 0.5,
        fj = z / 2 - 0.5;
      const i = Math.floor(fi),
        j = Math.floor(fj);
      const u = fi - i,
        v = fj - j;
      let sum = 0,
        wsum = 0;
      for (const [hh, ww] of [[g.get(i, j), (1 - u) * (1 - v)], [g.get(i + 1, j), u * (1 - v)], [g.get(i, j + 1), (1 - u) * v], [g.get(i + 1, j + 1), u * v]] as const) {
        if (hh === hh && ww > 0) {
          sum += hh * ww;
          wsum += ww;
        }
      }
      return wsum > 1e-6 ? sum / wsum : -3;
    };
    let seed = 7;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const check = (): void => {
      for (let k = 0; k < 4000; k++) {
        // from one chunk to another and back, as a frame's lookups jump from car to car
        const x = -60 + rnd() * 240,
          z = -60 + rnd() * 100;
        expect(g.heightAt(x, z)).toBe(plain(x, z));
      }
    };
    check();
    // the chunk asked for last is let go of with the rest
    expect(g.heightAt(100, 0)).not.toBe(-3);
    expect(g.forget(-500, 0, 100)).toBeGreaterThan(0);
    expect(g.heightAt(100, 0)).toBe(-3);
    g.merge(64 - 20, -20, w, h, e);
    check();
  });

  it('lets go of the ground far from the player, and only of that', () => {
    const g = new GroundGrid(2);
    // a chunk is 64 cells of 2 m: one at the origin, one 1280 m east
    g.merge(0, 0, 8, block(8, 3), block(8, 1));
    g.merge(640, 0, 8, block(8, 9), block(8, 1));
    expect(g.forget(0, 0, 3000)).toBe(0);
    expect(g.forget(0, 0, 1000)).toBe(1);
    expect(g.get(0, 0)).toBeCloseTo(3);
    expect(Number.isNaN(g.get(640, 0))).toBe(true);
    // gone, it can be measured again
    expect(g.merge(640, 0, 8, block(8, 9.5), block(8, 4))).toBe(64);
    expect(g.get(640, 0)).toBeCloseTo(9.5);
  });

  it('hands out a window with rows from the south', () => {
    const g = new GroundGrid(2);
    const h = new Float32Array([1, 2, 3, 4]); // north row 1 2, south row 3 4
    g.merge(0, 0, 2, h, block(2, 1));
    expect([...g.window(0, 1, 2, new Float32Array(4))]).toEqual([3, 4, 1, 2]);
  });

  it('smooths ripples and keeps a slope', () => {
    const n = 24;
    const h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = i * 0.1 + ((i + j) % 2 ? 0.2 : -0.2);
    smooth(h, n, 2);
    for (let j = 6; j < n - 6; j++) for (let i = 6; i < n - 6; i++) expect(Math.abs(h[j * n + i]! - i * 0.1)).toBeLessThan(0.03);
  });
});
