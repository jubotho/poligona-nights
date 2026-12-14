import { describe, expect, it } from 'vitest';
import { growTrees } from '../src/render/three/treeCut';

const N = 24;
const FIND = { seed: 3, grow: 1.5, reach: 3 };
const grid = (f: (i: number, j: number) => number): Float32Array => {
  const a = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) a[j * N + i] = f(i, j);
  return a;
};
const flags = (f: (i: number, j: number) => boolean): Uint8Array => Uint8Array.from(grid((i, j) => (f(i, j) ? 1 : 0)));

describe('finding photographed trees', () => {
  // a tree 8 m tall from column 4 to 9, a building 15 m tall right beside it from column 10
  const above = grid((i, j) => (j >= 6 && j < 12 ? (i >= 4 && i < 10 ? 8 : i >= 10 && i < 18 ? 15 : 0) : 0));
  const building = flags((i, j) => i >= 9 && i < 19 && j >= 5 && j < 13);

  it('grows from the crown over the whole tree, but never into the building', () => {
    // the crown from the photo only touches the tree's west edge
    const seeds = flags((i, j) => i >= 3 && i < 6 && j >= 8 && j < 10);
    const tree = growTrees(above, seeds, building, N, FIND);
    for (let j = 6; j < 12; j++) for (let i = 4; i < 9; i++) expect(tree[j * N + i]).toBe(1);
    for (let j = 0; j < N; j++) for (let i = 9; i < 19; i++) if (building[j * N + i]) expect(tree[j * N + i]).toBe(0);
    // one texel wider than the tree, on open ground
    expect(tree[7 * N + 3]).toBe(1);
    expect(tree[7 * N + 1]).toBe(0);
  });

  it('starts nothing where the photo crown stands over low ground', () => {
    const seeds = flags((i, j) => i >= 0 && i < 3 && j >= 16 && j < 20);
    expect(growTrees(above, seeds, building, N, FIND).every((v) => v === 0)).toBe(true);
  });

  it('does not grow further than it may reach', () => {
    const long = grid((_i, j) => (j === 3 ? 5 : 0));
    const seeds = flags((i, j) => i === 0 && j === 3);
    const tree = growTrees(long, seeds, new Uint8Array(N * N), N, FIND);
    expect(tree[3 * N + 3]).toBe(1);
    expect(tree[3 * N + 4]).toBe(1); // the one texel wider
    expect(tree[3 * N + 6]).toBe(0);
  });
});
