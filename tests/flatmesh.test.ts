import { describe, expect, it } from 'vitest';
import { FlatMesh } from '../src/render/three/util';

/** y of the geometric normal of every triangle: > 0 means it faces the sky. */
function facing(fm: FlatMesh): number[] {
  const p = fm.geometry().getAttribute('position').array;
  const out: number[] = [];
  for (let t = 0; t + 8 < p.length; t += 9) {
    const ux = p[t + 3]! - p[t]!, uz = p[t + 5]! - p[t + 2]!;
    const vx = p[t + 6]! - p[t]!, vz = p[t + 8]! - p[t + 2]!;
    out.push(uz * vx - ux * vz);
  }
  return out;
}

describe('FlatMesh', () => {
  it('turns every ground triangle face-up, whatever order it was built in', () => {
    // a double-sided material shades back faces dark: this used to draw a dark
    // disc wherever two road pieces met, because round caps wound the other way
    const fm = new FlatMesh();
    fm.ribbon([{ x: 0, y: 0 }, { x: 100, y: 20 }, { x: 160, y: 90 }], 40, 0.05, 0.1, true);
    fm.ribbon([{ x: 160, y: 90 }, { x: 0, y: 0 }], 40, 0.05, 0.1, true);
    fm.quad({ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }, 0.05);
    fm.quad({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, 0.05);
    fm.disc(50, 50, 20, 0.05, 0.1);
    const f = facing(fm);
    expect(f.length).toBeGreaterThan(40);
    expect(f.filter((y) => y < 0)).toEqual([]);
  });

  it('keeps each vertex with its own texture coordinate', () => {
    const fm = new FlatMesh();
    fm.disc(50, 50, 20, 0.05, 0.1);
    const g = fm.geometry();
    const p = g.getAttribute('position').array, uv = g.getAttribute('uv').array;
    for (let i = 0; i < p.length / 3; i++) {
      expect(uv[i * 2]).toBeCloseTo(p[i * 3]! * 0.1);
      expect(uv[i * 2 + 1]).toBeCloseTo(p[i * 3 + 2]! * 0.1);
    }
  });
});
