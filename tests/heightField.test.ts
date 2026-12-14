import { describe, expect, it } from 'vitest';
import { bilinear, fillHoles, planeBumps } from '../src/render/three/heightField';

const N = 32;
/** A street climbing 0.1 m per texel eastwards. */
const ramp = (i: number): number => i * 0.1;

function field(f: (i: number, j: number) => number): Float32Array {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = f(i, j);
  return h;
}

describe('height field', () => {
  it('planes off a parked car and keeps the slope', () => {
    const h = field((i, j) => ramp(i) + (i >= 14 && i < 17 && j >= 10 && j < 12 ? 1.5 : 0));
    const known = new Uint8Array(N * N).fill(1);
    planeBumps(h, known, N, 3);
    for (let j = 4; j < N - 4; j++) for (let i = 4; i < N - 4; i++) expect(h[j * N + i]).toBeCloseTo(ramp(i), 4);
  });

  it('keeps a step down (a lower street beside a higher one)', () => {
    const h = field((i) => (i < 16 ? 2 : 0));
    const known = new Uint8Array(N * N).fill(1);
    planeBumps(h, known, N, 3);
    expect(h[10 * N + 8]).toBe(2);
    expect(h[10 * N + 24]).toBe(0);
  });

  it('fills the hole a building leaves with the ground round it', () => {
    const h = field((i) => ramp(i));
    const known = new Uint8Array(N * N).fill(1);
    for (let j = 8; j < 20; j++) {
      for (let i = 8; i < 20; i++) {
        h[j * N + i] = 30; // the roof
        known[j * N + i] = 0;
      }
    }
    fillHoles(h, known, N);
    for (let j = 8; j < 20; j++) for (let i = 8; i < 20; i++) expect(Math.abs(h[j * N + i]! - ramp(i))).toBeLessThan(0.6);
  });

  it('samples between texels and clamps at the edges', () => {
    const h = field((i, j) => i + 10 * j);
    expect(bilinear(h, N, 2.5, 3.25)).toBeCloseTo(2.5 + 32.5, 5);
    expect(bilinear(h, N, -5, 0)).toBe(0);
    expect(bilinear(h, N, 99, 0)).toBe(N - 1);
  });
});
